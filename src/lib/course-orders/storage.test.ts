import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { toOrderRecord } from "./server";
import type { CourseOrder } from "./types";

const courseId = "00000000-0000-4000-8000-000000000001";
const otherCourseId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const outsiderId = "00000000-0000-4000-8000-000000000004";
const row: CourseOrder = {
  productName: "실전 강의 - 기본반", optionName: "기본반", memberName: "수강생", phone: "01012345678",
  email: "test@example.com", paymentAmount: 500000, refundAmount: 0, currentAmount: 500000,
  status: "결제완료", paymentMethod: "카드", rs: "RS", adMedia: "유튜브", inflowType: "광고", paymentId: "p1", orderId: "o1", paymentDate: "2026-09-10", refundDate: "",
};

test("실제 SQL로 필드 저장·재업로드 갱신·강의 격리·실패 롤백·권한을 검증한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;
      create table auth.users(id uuid primary key);
      create table public.courses(id uuid primary key, workspace_id uuid not null);
      create table public.workspace_members(workspace_id uuid, user_id uuid);
      insert into auth.users values ('${userId}'), ('${outsiderId}');
      insert into public.courses values ('${courseId}', '${courseId}'), ('${otherCourseId}', '${otherCourseId}');
      insert into public.workspace_members values ('${courseId}', '${userId}'), ('${otherCourseId}', '${outsiderId}');
      grant usage on schema public, auth to authenticated;
      grant select on public.courses, public.workspace_members to authenticated;
    `);
    await db.exec(await readFile("supabase/migrations_archive/20260929/202609120001_course_orders.sql", "utf8"));
    const paymentDateMigration = await readFile("supabase/migrations/20261006072837_store_course_order_payment_date.sql", "utf8");
    await db.exec(paymentDateMigration.split("create or replace function public.paid_roster_snapshot")[0]);
    const completionMigration = (await readdir("supabase/migrations")).find(
      (name) => name.endsWith("_course_order_payment_completed_at.sql"),
    );
    assert.ok(completionMigration);
    await db.exec(await readFile(`supabase/migrations/${completionMigration}`, "utf8"));
    const save = (records: unknown[], course = courseId, user = userId) => db.query(
      "select public.import_course_orders($1, $2, $3, $4::jsonb)", [course, user, "orders.xlsx", JSON.stringify(records)],
    );
    await save([toOrderRecord(row)]);
    const { rows: [stored] } = await db.query<Record<string, unknown>>("select * from course_orders");
    for (const [key, value] of Object.entries(toOrderRecord(row))) {
      const actual = stored[key] instanceof Date && typeof value === "string"
        ? stored[key].toISOString().slice(0, 10)
        : stored[key] === null ? null : typeof value === "number" ? Number(stored[key]) : stored[key];
      assert.equal(actual, value, key);
    }
    const updated = { ...row, refundAmount: 100000, currentAmount: 400000, refundDate: "2026-09-12", status: "부분환불" };
    await save([toOrderRecord(updated)]);
    assert.equal((await db.query("select id from course_orders")).rows.length, 1);
    const { rows: [refunded] } = await db.query<Record<string, unknown>>("select * from course_orders");
    assert.equal(refunded.id, stored.id);
    assert.equal(Number(refunded.refund_amount), 100000);
    assert.equal(Number(refunded.current_amount), 400000);
    assert.equal((refunded.refund_date as Date).toISOString().slice(0, 10), "2026-09-12");
    const record = toOrderRecord(row);
    const completedAt = async () => (await db.query<{ value: string | null }>(
      "select payment_completed_at::text as value from course_orders where id = $1", [stored.id],
    )).rows[0].value;
    assert.equal(await completedAt(), null);
    await save([{ ...record, payment_completed_at: "2026-09-10T23:59:45" }]);
    assert.equal(await completedAt(), "2026-09-10 23:59:45");
    await save([record]);
    assert.equal(await completedAt(), "2026-09-10 23:59:45");
    await save([{ ...record, payment_date: "2026-09-11" }]);
    assert.equal(await completedAt(), null);
    await save([{ ...record, payment_completed_at: "2026-09-10T00:00:00" }]);
    assert.equal(await completedAt(), "2026-09-10 00:00:00");
    await save([{ ...record, payment_completed_at: null }]);
    assert.equal(await completedAt(), null);
    await save([toOrderRecord({ ...row, orderId: "o2", paymentId: "p2" })]);
    assert.equal((await db.query("select id from course_orders")).rows.length, 2);
    await save([toOrderRecord(row)], otherCourseId, outsiderId);
    assert.equal((await db.query("select id from course_orders where course_id = $1", [otherCourseId])).rows.length, 1);
    await assert.rejects(save([toOrderRecord(row)], otherCourseId), /권한/);
    const importCount = (await db.query("select id from course_order_imports")).rows.length;
    await assert.rejects(save([toOrderRecord({ ...row, orderId: "new" }), { ...toOrderRecord(row), current_amount: "invalid" }]), /numeric/);
    assert.equal((await db.query("select id from course_order_imports")).rows.length, importCount);
    assert.equal((await db.query("select id from course_orders")).rows.length, 3);
    await db.exec(`set role authenticated; select set_config('test.user_id', '${userId}', false);`);
    assert.equal((await db.query("select id from course_orders")).rows.length, 2);
    // The other course's one import is hidden by RLS.
    assert.equal((await db.query("select id from course_order_imports")).rows.length, importCount - 1);
    await assert.rejects(save([toOrderRecord(row)]), /permission denied/);
    await db.exec("reset role");
    const split = { ...row, splitOrderNumber: "SPLIT-1", paymentId: "part-1" };
    await save([toOrderRecord(split)]);
    const key = toOrderRecord(split).record_key;
    const firstSplit = await db.query<{ id: string }>("select id from course_orders where course_id = $1 and record_key = $2", [courseId, key]);
    await save([toOrderRecord({ ...split, orderId: "changed-order-id", paymentId: "part-1 / part-2", paymentAmount: 1000000, refundAmount: 100000, currentAmount: 900000, refundDate: "2026-09-12" })]);
    const splitReload = await db.query<{ id: string; payment_id: string; current_amount: string }>("select id, payment_id, current_amount from course_orders where course_id = $1 and record_key = $2", [courseId, key]);
    assert.equal(splitReload.rows.length, 1);
    assert.equal(splitReload.rows[0].id, firstSplit.rows[0].id);
    assert.equal(splitReload.rows[0].payment_id, "part-1 / part-2");
    assert.equal(Number(splitReload.rows[0].current_amount), 900000);
    const replacementFile = (await readdir("supabase/migrations")).find(name => name.endsWith("_replace_course_orders_atomically.sql"));
    assert.ok(replacementFile);
    await db.exec(await readFile(`supabase/migrations/${replacementFile}`, "utf8"));
    const replace = (records: unknown[]) => db.query(
      "select public.replace_course_orders($1,$2,$3,$4::jsonb)", [courseId, userId, "refunds.xlsx", JSON.stringify(records)],
    );
    const refundRecord = toOrderRecord({ ...row, status: "전액환불", currentAmount: 0, refundAmount: row.paymentAmount });
    const ordersBefore = () => db.query("select id, import_id, status from course_orders order by id");
    const before = (await ordersBefore()).rows;
    await db.exec(`create function fail_cleanup() returns trigger language plpgsql as $$ begin raise exception 'fixture cleanup failed'; end $$;
      create trigger fail_cleanup before delete on course_orders for each row execute function fail_cleanup();`);
    await assert.rejects(replace([refundRecord]), /fixture cleanup failed/);
    assert.deepEqual((await ordersBefore()).rows, before);
    await db.exec("drop trigger fail_cleanup on course_orders");
    await replace([refundRecord]);
    assert.deepEqual((await db.query("select id,status from course_orders where course_id=$1", [courseId])).rows, [
      { id: stored.id, status: "전액환불" },
    ]);
    assert.equal((await db.query("select id from course_orders where course_id=$1", [otherCourseId])).rows.length, 1);
  } finally { await db.close(); }
});
