import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import writeXlsxFile from "write-excel-file/node";
import { refundAmount, refundDate } from "@/lib/jobs/refund";
import { COURSE_ORDER_HEADERS } from "./parse";
import { readCourseOrderUpload, saveCourseOrders, syncPaidRosterAfterOrderImport, toOrderRecord } from "./server";
import { applyErpOrderImport, projectErpOrders, restoreErpOrderImport } from "./erp-recovery";
import type { CourseOrder } from "./types";
import {
  isDefaultRosterChange,
  isRosterEligibleOrder,
  planAutomaticPaidRosterSync,
  planPaidRoster,
  type ReconcileOrder,
  type ReconcileEnrollment,
  type RosterSnapshot,
} from "./reconcile-roster";

const order = (id: string, extra: Partial<ReconcileOrder> = {}): ReconcileOrder => ({
  id, record_key: id, member_name: "검증학생", phone: "01012345678", email: "test@example.test",
  status: "결제완료", current_amount: 120000, refund_amount: 0, payment_amount: 120000, option_name: "기본반",
  payment_date: "2026-09-21", ...extra,
});
const enrollment = (id: string, values: Record<string, unknown> = {}): ReconcileEnrollment => ({
  id, source_row_number: 2, normalized_phone: "01012345678", student_id: null, is_extra_participant: false, is_manually_added: false,
  original_values: {}, normalized_values: { customerName: "검증학생", phone: "01012345678", email: "test@example.test", optionName: "기본반", paymentAmount: "120000", orderRecordKey: id, ...values },
});
const state = (orders: ReconcileOrder[], enrollments: ReconcileEnrollment[]): RosterSnapshot => ({ courseName: "강의", webinarDate: "2026-09-20", jobId: "job", version: 1, orders, enrollments });
const refund = order("old", { status: "전액환불", current_amount: 0, refund_amount: 120000 });

test("ERP는 기간 밖의 주문을 유지하고, 재시도·잘못된 반영·후속 수정을 구분해 주문과 환불 명단을 복원한다", async () => {
  const db = new PGlite();
  const actor = randomUUID(), workspace = randomUUID(), course = randomUUID();
  try {
    await installRosterSchema(db);
    await db.exec("create table if not exists public.message_recipients(enrollment_id uuid references public.job_enrollments(id) on delete cascade)");
    const file = (await readdir("supabase/migrations")).find(name => name.endsWith("_restore_erp_course_order_imports.sql"));
    assert.ok(file);
    await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
    await db.query("insert into auth.users values ($1)", [actor]);
    await db.query("insert into workspaces(id,name) values ($1,'테스트')", [workspace]);
    await db.query("insert into workspace_members(workspace_id,user_id) values ($1,$2)", [workspace, actor]);
    await db.query("insert into courses(id,workspace_id,name,free_webinar_at) values ($1,$2,'강의','2026-09-20')", [course, workspace]);
    const excelProducts = ["엑셀 전용 상품"];
    await db.query("update courses set order_matched_products=$2 where id=$1", [course, excelProducts]);
    const snap = async () => (await db.query<{ s: RosterSnapshot }>("select paid_roster_snapshot($1,$2) s", [course,actor])).rows[0].s;
    const matching = async () => (await db.query<{ p: string[] }>("select order_matched_products p from courses where id=$1", [course])).rows[0].p;
    const admin = { async rpc(name: string, p: Record<string, unknown>) {
      let sql: string, args: unknown[];
      if (name === "apply_erp_order_import") {
        sql = "select apply_erp_order_import($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::text[],$8::text[],$9::jsonb) as result";
        args = [p.p_course_id,p.p_actor_id,p.p_request_id,p.p_file_name,JSON.stringify(p.p_rows),JSON.stringify(p.p_snapshot),
          p.p_expected_products,p.p_products,JSON.stringify(p.p_changes)];
      } else {
        assert.equal(name, "restore_erp_order_import");
        sql = "select restore_erp_order_import($1,$2,$3) as result";
        args = [p.p_course_id,p.p_actor_id,p.p_import_id];
      }
      try { return {data:(await db.query<{result:string}>(sql,args)).rows[0].result,error:null}; }
      catch (error) { if (!["40001", "02000"].includes((error as {code:string}).code)) throw error; return {data:null,error}; }
    } } as unknown as Parameters<typeof applyErpOrderImport>[0];
    const sample: CourseOrder = { productName:"강의 - 기본", optionName:"기본", memberName:"가", phone:"01012345678", email:"",
      paymentAmount:100,refundAmount:0,currentAmount:100,status:"결제완료",paymentMethod:"카드",rs:"",adMedia:"",inflowType:"",
      paymentId:"paid1",orderId:"ord1",paymentDate:"2026-09-21",refundDate:"" };
    const add = async (rows: CourseOrder[], requestId = randomUUID(), saved = snap()) => applyErpOrderImport(admin, {
      courseId:course,userId:actor,fileName:"ERP.xlsx",rows,requestId,snapshot:await saved,expectedProducts:await matching(),
      products:[...new Set(rows.map(r=>r.productName))],
    });
    const restore = (id: string) => restoreErpOrderImport(admin,course,actor,id);
    const firstState = await snap();
    const firstReq = randomUUID();
    const first = await add([sample], firstReq);
    assert.equal((await snap()).enrollments.length, 1);
    assert.deepEqual(await matching(), excelProducts);
    const recoveryMetadata = () => db.query("select import_id, selected_products from erp_order_recovery where course_id=$1", [course]);
    const firstRecovery = [{import_id: first.importId, selected_products: [sample.productName]}];
    assert.deepEqual((await recoveryMetadata()).rows, firstRecovery);
    const noChange = randomUUID();
    await assert.rejects(add([sample],noChange), /변경된 주문과 수강생이 없습니다/);
    assert.deepEqual((await recoveryMetadata()).rows, firstRecovery);
    assert.equal((await db.query("select 1 from course_order_imports where erp_request_id=$1",[noChange])).rows.length,0);
    await assert.rejects(add([sample],firstReq), /이미 처리/);
    await assert.rejects(db.query("select restore_erp_order_import($1,$2,$3)",[course,randomUUID(),first.importId]), /privilege|permission/i);
    // Downstream use of the ERP-created job/enrollment cannot be cascade-deleted.
    const enrollmentId = (await snap()).enrollments[0].id;
    await db.query("insert into message_recipients(enrollment_id) values ($1)",[enrollmentId]);
    await assert.rejects(restore(first.importId), /반영 후/);
    await db.query("delete from message_recipients where enrollment_id=$1",[enrollmentId]);
    await db.exec("create table fixture_job_note(job_id uuid references course_jobs(id) on delete cascade)");
    await db.query("insert into fixture_job_note values ($1)",[(await snap()).jobId]);
    await assert.rejects(restore(first.importId), /반영 후/);
    assert.equal((await db.query("select * from fixture_job_note")).rows.length,1);
    await db.exec("delete from fixture_job_note");
    await restore(first.importId);
    assert.deepEqual(await snap(),firstState);
    assert.deepEqual(await matching(),excelProducts);
    await assert.rejects(add([sample],firstReq), /이미 처리/);
    await assert.rejects(restore(first.importId), /반영 후/);
    await add([sample]);
    const old = await snap();
    // Failing after the order upsert must also roll back its receipt and
    // restore point. Simulate an unresolvable deferred ID in roster planning.
    const invalidRequest = randomUUID();
    const invalidChanges = JSON.stringify([{kind:"add",recordKey:"missing",targetId:null,removeIds:[]}]);
    const record = toOrderRecord({...sample,currentAmount:75});
    await assert.rejects(db.query(
      "select apply_erp_order_import($1,$2,$3,'ERP.xlsx',$4,$5,$6,$7,$8)",
      [course,actor,invalidRequest,JSON.stringify([record]),JSON.stringify(old),await matching(),[sample.productName],invalidChanges],
    ), /Invalid ERP roster order/);
    assert.equal((await db.query("select id from course_order_imports where erp_request_id=$1",[invalidRequest])).rows.length,0);
    assert.deepEqual(await snap(),old);
    const newOrder = { ...sample, memberName:"나",phone:"01087654321",paymentId:"paid2",orderId:"ord2",productName:"강의 - 추가" };
    const refunded = {...sample,status:"전액환불",currentAmount:0,refundAmount:100,refundDate:"2026-09-23"};
    const mixed = await add([refunded,newOrder]);
    assert.deepEqual((await recoveryMetadata()).rows,[{import_id: mixed.importId, selected_products: [sample.productName,newOrder.productName]}]);
    assert.deepEqual(await matching(),excelProducts);
    const changed = await snap();
    assert.equal(changed.orders.length,2);
    assert.equal(changed.enrollments.length,2);
    assert.equal(changed.enrollments.filter(e=>refundDate(e.normalized_values)).length,1);
    assert.equal(await db.query("select 1 from students").then(r=>r.rows.length),0);
    await assert.rejects(add([sample],randomUUID(),Promise.resolve(old)), /이미 처리/);
    const paidEnrollment = changed.enrollments.find(e=>!refundDate(e.normalized_values));
    assert.ok(paidEnrollment);
    const editId = paidEnrollment.id;
    await db.query("update job_enrollments set normalized_values=normalized_values||jsonb_build_object('memo','후속 메모') where id=$1",[editId]);
    await assert.rejects(restore(mixed.importId), /반영 후/);
    await db.query("update job_enrollments set normalized_values=jsonb_set(normalized_values,'{memo}',$2::jsonb) where id=$1",
      [editId,JSON.stringify(paidEnrollment.normalized_values.memo)]);
    const updatedExcelProducts = ["다른 사용자가 선택한 엑셀 상품"];
    await db.query("update courses set order_matched_products=$2 where id=$1", [course, updatedExcelProducts]);
    await restore(mixed.importId);
    assert.deepEqual(await snap(),old);
    assert.deepEqual(await matching(),updatedExcelProducts);
    const other = await add([newOrder]);
    assert.equal((await snap()).orders.length,2);
    await restore(other.importId);
    assert.deepEqual(await snap(),old);
    assert.throws(()=>projectErpOrders(old,[{...sample,productName:"개명된 강의"}]), /상품명/);
    const split = {...sample,splitOrderNumber:"split",paymentId:"part1 / part2"};
    const splitSnapshot = projectErpOrders({...firstState,orders:[]},[split]);
    assert.throws(()=>projectErpOrders(splitSnapshot,[{...split,paymentId:"part2"}]), /분할결제/);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from erp_order_recovery"), /permission denied/);
    await assert.rejects(db.query("select restore_erp_order_import($1,$2,$3)",[course,actor,other.importId]), /permission denied/);
  } finally { await db.close(); }
});

test("먼저 가져온 엑셀 명단은 같은 결제ID·주문항목이 양쪽에 한 건씩일 때만 자동 연결한다", () => {
  const sale = order("order", { payment_id: "payment", product_name: "강의 - 기본반" });
  const row = enrollment("imported", { orderRecordKey: undefined, paymentId: "payment", memo: "보존" });
  row.original_values["주문항목명"] = sale.product_name;
  const run = (orders: ReconcileOrder[], rows: ReconcileEnrollment[]) => planAutomaticPaidRosterSync(state(orders, rows));
  const change = run([sale], [row]).changes;
  assert.deepEqual(change.map(c => [c.kind, c.orderId, c.targetId, c.removeIds]), [["update", sale.id, row.id, []]]);
  for (const result of [
    run([sale, { ...sale, id: "other", record_key: "other" }], [row]),
    run([sale], [row, { ...row, id: "other" }]),
    run([sale], [row, enrollment(sale.record_key)]),
    run([{ ...sale, product_name: "다른 상품" }], [row]),
    run([sale], [{ ...row, is_manually_added: true }]),
    run([sale], [{ ...row, is_extra_participant: true }]),
  ]) {
    assert.equal(result.changes.length, 0);
    assert.ok(result.reviewRequiredCount > 0);
  }
  assert.equal(run([sale], [enrollment(sale.record_key, { productName: sale.product_name })]).changes.length, 0);
});

test("동일 주문의 결제항목·옵션·금액 변경을 각각 감지하고 저장 후에는 변경 없음으로 처리한다", () => {
  for (const patch of [{ product_name: "새 강의" }, { option_name: "심화반" }, { payment_amount: 150000 }]) {
    const source = order("same", { product_name: "강의", ...patch });
    const saved = enrollment("same", { productName: "강의", memo: "보존", groupChatJoined: true });
    const original = structuredClone(saved);
    const plan = planPaidRoster(state([source], [saved]), [source.id]);
    assert.equal(plan.changes.length, 1);
    assert.equal(plan.changes[0].kind, "update");
    assert.deepEqual(plan.changes[0].before, { productName: "강의", optionName: "기본반", paymentAmount: 120000 });
    assert.deepEqual(saved, original);
    saved.normalized_values = { ...saved.normalized_values, ...plan.changes[0].after };
    assert.equal(planPaidRoster(state([source], [saved]), [source.id]).unchangedCount, 1);
  }
  const legacy = planPaidRoster(state([order("same", { product_name: "강의" })], [enrollment("same")]), ["same"]);
  assert.equal(legacy.changes[0].before?.productName, "");
  assert.equal(legacy.changes[0].after.productName, "강의");
});

test("환불 후 재결제는 기존 결제자와 연결하며 실제 수강생 연락처를 매칭에 쓰지 않는다", () => {
  const old = enrollment("old", { customerName: "수정한 이름", hasDifferentStudent: true, studentName: "실제학생", studentPhone: "01099998888", groupChatJoined: true });
  const before = structuredClone(old);
  const plan = planPaidRoster(state([refund, order("new", { phone: "+82 10-1234-5678", option_name: "심화반", payment_amount: 150000 })], [old]), ["new"]);
  assert.equal(plan.changes.length, 1);
  assert.equal(plan.changes[0].kind, "update");
  assert.equal(plan.changes[0].targetId, "old");
  assert.deepEqual(plan.changes[0].after, { optionName: "심화반", paymentAmount: 150000 });
  assert.deepEqual(old, before); // Preview is read-only.
});

test("결제항목명 변경으로 주문 키가 바뀌어도 유일한 결제ID·주문번호로 기존 행을 갱신한다", () => {
  const original = enrollment("old", { paymentId: "payment-1", memo: "보존", customerName: "수정된 이름", hasDifferentStudent: true, studentPhone: "01099998888" });
  const changed = order("new", { payment_id: "payment-1", product_name: "새 결제항목", option_name: "심화반", payment_amount: 200000 });
  const plan = planPaidRoster(state([changed], [original]), ["new"]);
  assert.equal(plan.changes.length, 1);
  assert.equal(plan.changes[0].kind, "update");
  assert.equal(plan.changes[0].targetId, "old");
  assert.equal(plan.conflicts.length, 0);
  assert.equal(planAutomaticPaidRosterSync(state([changed], [original])).changes[0].kind, "update");
  const tracked = enrollment("old", { orderSourceId: "order-1", orderPaymentId: "payment-2" });
  assert.equal(planPaidRoster(state([{ ...changed, order_id: "order-1", payment_id: "payment-3" }], [tracked]), ["new"]).changes[0].kind, "update");
  for (const snapshot of [
    state([changed, { ...changed, id: "another", record_key: "another" }], [original]),
    state([changed], [original, { ...original, id: "duplicate" }]),
  ]) {
    const ambiguous = planPaidRoster(snapshot, ["new"]);
    assert.equal(ambiguous.changes.length, 0);
    assert.equal(ambiguous.conflicts.length, 1);
  }
  assert.equal(planPaidRoster(state([{ ...changed, payment_id: "different" }], [enrollment("old", { paymentId: "payment-1" })]), ["new"]).conflicts.length, 1);
});

test("이미 생긴 중복은 환불 전 명단을 유지하고 재결제 추가분만 정리하도록 제안한다", () => {
  const plan = planPaidRoster(state([refund, order("new")], [enrollment("old", { memo: "보존" }), enrollment("new")]), ["new"]);
  assert.equal(plan.changes[0].kind, "merge");
  assert.equal(plan.changes[0].targetId, "old");
  assert.deepEqual(plan.changes[0].removeIds, ["new"]);
  const updated = enrollment("old", { orderRecordKey: "new" });
  assert.equal(planPaidRoster(state([refund, order("new")], [updated]), ["new"]).unchangedCount, 1);
});

test("동명이인·정상 다중구매는 합치지 않고 모호하거나 별도 편집된 중복은 보류한다", () => {
  assert.equal(planPaidRoster(state([refund, order("new", { phone: "01088887777" })], [enrollment("old")]), ["new"]).changes[0].kind, "add");
  assert.equal(planPaidRoster(state([order("old"), order("new")], [enrollment("old")]), ["new"]).changes[0].kind, "add");
  for (const snapshot of [
    state([refund, order("new"), order("another")], [enrollment("old")]),
    state([refund, order("new")], [enrollment("old"), enrollment("new", { memo: "새 기록에도 메모" })]),
    state([order("new")], [enrollment("old")]),
  ]) {
    const plan = planPaidRoster(snapshot, ["new"]);
    assert.equal(plan.changes.length, 0);
    assert.equal(plan.conflicts.length, 1);
  }
});

test("부분환불 주문은 유료수강생으로 유지하고 별도 재결제와 입금대기를 구분한다", () => {
  const partial = order("old", { status: "부분환불", current_amount: 100000, refund_amount: 20000 });
  const repaid = planPaidRoster(state([partial, order("new")], [enrollment("old")]), ["new"]).changes[0];
  assert.equal(repaid.kind, "add");
  assert.equal(repaid.targetId, null);
  assert.equal(repaid.orderId, "new");
  assert.equal(planPaidRoster(state([order("pending", { status: "입금대기" })], []), ["pending"]).changes.length, 0);
});

test("웨비나보다 이른 결제는 신규 결제자에서 제외하고 기존 결제자도 제외 대상으로 만든다", () => {
  const before = order("before", { payment_date: "2026-09-19" });
  const sameDay = order("same-day", { payment_date: "2026-09-20", phone: "01099998888" });
  const snapshot = state([before, sameDay], [enrollment("before")]);
  const manual = planPaidRoster(snapshot, [before.id, sameDay.id]);
  assert.equal(manual.changes.some((change) => change.kind === "add" && change.orderId === before.id), false);
  assert.equal(manual.changes.some((change) => change.kind === "add" && change.orderId === sameDay.id), true);
  const removal = manual.changes.find((change) => change.kind === "remove");
  assert.equal(removal?.targetId, "before");
  assert.match(removal?.reason ?? "", /웨비나일/);
  const automatic = planAutomaticPaidRosterSync(snapshot);
  assert.equal(automatic.beforeWebinarExcludedCount, 1);
  assert.equal(automatic.changes.some((change) => change.kind === "remove"), true);
});

test("전액환불·취소·누락 주문은 제외하고 부분환불 주문은 남은 매출로 유지한다", () => {
  for (const status of ["전액환불", "주문취소"]) {
    const s = state([order("old", { status, current_amount: 0 })], [enrollment("old")]);
    const before = structuredClone(s);
    const changes = planPaidRoster(s, []).changes;
    assert.equal(changes.length, 1);
    assert.equal(changes[0].kind, "remove");
    assert.equal(changes[0].targetId, "old");
    assert.deepEqual(s, before);
  }
  const missing = planPaidRoster(state([], [enrollment("old")]), []).changes[0];
  assert.equal(missing.kind, "remove");
  assert.equal(missing.orderId, null);
  assert.match(missing.reason, /없어졌습니다/);
  const partialChanges = planPaidRoster(
    state([order("old", { status: "부분환불", current_amount: 10000, refund_amount: 110000 })], [enrollment("old")]),
    ["old"],
  ).changes;
  assert.equal(partialChanges.length, 1);
  assert.equal(partialChanges[0].kind, "update");
  assert.equal(partialChanges[0].after.paymentAmount, 10000);
  assert.equal(planPaidRoster(state([order("old")], [enrollment("old")]), []).changes.length, 0); // Omitted selection is not an absent order.
  for (const row of [enrollment("old", { refundedAt: "2026-09-18" }), enrollment("old", { orderRecordKey: "" }), { ...enrollment("old"), is_manually_added: true }]) {
    assert.equal(planPaidRoster(state([], [row]), []).changes.length, 0);
  }
  assert.equal(planPaidRoster(state([refund, order("new")], [enrollment("old")]), []).changes.length, 0); // Repurchase not selected: retain old entry.
  assert.equal(planPaidRoster(state([order("old", { status: "주문취소", current_amount: 0 }), order("new")], [enrollment("old")]), ["new"]).changes[0].kind, "update");
});

test("주문 갱신 자동 동기화는 신규 결제자를 추가하고 환불·재결제를 반영하며 누락 주문은 확인 대상으로 둔다", () => {
  const cancelled = planAutomaticPaidRosterSync(
    state([refund], [enrollment("old")]),
  );
  assert.equal(cancelled.changes.length, 1);
  assert.equal(cancelled.changes[0].kind, "remove");

  const partial = planAutomaticPaidRosterSync(
    state(
      [order("old", { status: "부분환불", current_amount: 10000, refund_amount: 110000 })],
      [enrollment("old")],
    ),
  );
  assert.equal(partial.changes.length, 1);
  assert.equal(partial.changes[0].kind, "update");
  assert.equal(partial.changes[0].after.paymentAmount, 10000);
  assert.equal(partial.reviewRequiredCount, 0);

  const archived = enrollment("old", {
    refundedAt: "2026-09-15T00:00:00Z",
    refundedBy: "actor",
    refundSource: "order_roster_review",
    memo: "참여 이력 보존",
  });
  const repaid = planAutomaticPaidRosterSync(
    state([refund, order("new", { payment_amount: 150000 })], [archived]),
  );
  assert.equal(repaid.changes.length, 1);
  assert.equal(repaid.changes[0].kind, "update");
  assert.equal(repaid.changes[0].targetId, "old");
  assert.equal(repaid.changes[0].orderId, "new");
  assert.equal(repaid.reviewRequiredCount, 0);

  const repaidWithoutOldOrder = planAutomaticPaidRosterSync(
    state([order("new")], [archived]),
  );
  assert.equal(repaidWithoutOldOrder.changes.length, 1);
  assert.equal(repaidWithoutOldOrder.changes[0].kind, "update");
  assert.equal(repaidWithoutOldOrder.reviewRequiredCount, 0);

  const missing = planAutomaticPaidRosterSync(state([], [enrollment("old")]));
  assert.equal(missing.changes.length, 0);
  assert.equal(missing.reviewRequiredCount, 1);

  const newPayer = planAutomaticPaidRosterSync(state([order("new")], []));
  assert.deepEqual(newPayer.changes.map(change => change.kind), ["add"]);
  assert.equal(newPayer.reviewRequiredCount, 0);

  const ambiguousRepurchase = planAutomaticPaidRosterSync(
    state([refund, order("new"), order("another")], [enrollment("old")]),
  );
  assert.equal(ambiguousRepurchase.changes.length, 0);
  assert.equal(ambiguousRepurchase.reviewRequiredCount, 2);
});

async function installRosterSchema(db: PGlite) {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user_id',true),'')::uuid $$;`);
  const foundation = await readFile("supabase/migrations_archive/20260929/202608260001_foundation.sql", "utf8");
  await db.exec(foundation.split("create function public.handle_new_user")[0].replace('create extension if not exists "pgcrypto";', ""));
  await db.exec(`create table public.courses(id uuid primary key, workspace_id uuid not null references workspaces, name text not null, free_webinar_at timestamptz not null);
    alter table public.course_jobs add column course_id uuid references public.courses on delete set null;
    alter table public.job_enrollments add column is_extra_participant boolean not null default false, add column is_manually_added boolean not null default false;
    create unique index on public.job_enrollments(job_id,version,source_row_number);`);
  for (const name of ["202609120001_course_orders", "202609160002_paid_course_rosters", "202609160005_paid_roster_reconciliation", "202609180001_paid_roster_removal_review"]) {
    await db.exec(await readFile(`supabase/migrations_archive/20260929/${name}.sql`, "utf8"));
  }
  const migrations = await readdir("supabase/migrations");
  for (const suffix of [
    "_reactivate_repaid_course_students.sql",
    "_store_course_order_payment_date.sql",
    "_exclude_partial_refunds_from_paid_roster.sql",
    "_track_paid_roster_payment_items.sql",
    "_sync_marked_refund_roster.sql",
    "_store_refund_application_amounts.sql",
    "_retain_partial_refunds_in_paid_roster.sql",
    "_course_order_payment_completed_at.sql",
    "_reconcile_course_order_refunds.sql",
    "_replace_course_orders_atomically.sql",
    "_remember_course_order_products.sql",
    "_roster_refund_transitions.sql",
    "_reset_refunded_roster_group_chat.sql",
    "_store_roster_refund_processing_details.sql",
  ]) {
    const filename = migrations.find(name => name.endsWith(suffix));
    assert.ok(filename, suffix);
    await db.exec(await readFile(`supabase/migrations/${filename}`, "utf8"));
  }
}

test("선택 반영은 결제항목·가격·옵션을 수정하고 개인 정보 보존, 중복 정리, 이력, 동시 수정 검증을 원자적으로 수행한다", async () => {
  const db = new PGlite();
  const actor = randomUUID(), outsider = randomUUID(), workspace = randomUUID(), course = randomUUID();
  try {
    await installRosterSchema(db);
    await db.query("insert into auth.users values($1),($2)", [actor, outsider]);
    await db.query("insert into workspaces(id,name) values($1,'Test')", [workspace]);
    await db.query("insert into workspace_members(workspace_id,user_id) values($1,$2)", [workspace, actor]);
    await db.query("insert into courses values($1,$2,'검증 강의','2026-09-20 19:00:00+09')", [course, workspace]);
    const importId = (await db.query<{ id: string }>("insert into course_order_imports(course_id,file_name,row_count) values($1,'test.xlsx',3) returning id", [course])).rows[0].id;
    const insert = async (key: string, phone = "01012345678", paymentDate = "2026-09-21") => (await db.query<{ id: string }>(`insert into course_orders(course_id,record_key,product_name,option_name,member_name,phone,email,payment_amount,refund_amount,current_amount,status,payment_method,rs,payment_id,payment_date,import_id)
      values($1,$2,'강의','기본반','검증학생',$3,'test@example.test',120000,0,120000,'결제완료','카드','기존 RS','old-payment',$4,$5) returning id`, [course, key, phone, paymentDate, importId])).rows[0].id;
    const snapshot = async () => (await db.query<{ s: RosterSnapshot }>("select paid_roster_snapshot($1,$2) s", [course, actor])).rows[0].s;
    const apply = async (s: RosterSnapshot, ids: string[], who = actor) => {
      const ops = planPaidRoster(s, ids).changes.filter(change => change.kind !== "remove")
        .map(({ orderId, targetId, removeIds }) => ({ orderId, targetId, removeIds }));
      return (await db.query<{ id: string }>("select apply_paid_roster_changes($1,$2,$3::jsonb,$4::jsonb) id", [course, who, JSON.stringify(s), JSON.stringify(ops)])).rows[0].id;
    };
    const oldId = await insert("old");
    const empty = await snapshot();
    assert.equal(empty.jobId, null);
    const jobId = await apply(empty, [oldId]);
    await db.query(`update job_enrollments set normalized_values=normalized_values || '{"groupChatJoined":true,"memo":"보존할 메모","hasDifferentStudent":true,"studentName":"실제학생","studentPhone":"01055556666","custom":"추가 정보"}',is_extra_participant=true where job_id=$1`, [jobId]);
    await db.query("update course_orders set status='전액환불',refund_amount=120000,current_amount=0 where id=$1", [oldId]);
    const newId = await insert("new");
    // Reproduce the pre-fix duplicate without modifying the old enrollment.
    await db.query("select save_course_paid_roster($1,$2,$3::uuid[])", [course, actor, [newId]]);
    const extraId = await insert("extra", "01077778888");
    // Change the source after the accidental duplicate was created; both rows still refer to the same payer.
    await db.query("update course_orders set option_name='심화반',payment_amount=150000,current_amount=150000,payment_method='계좌이체',payment_id='new-payment',rs='새 RS' where id=$1", [newId]);
    // Keep duplicate at its source values so no manual-edit conflict is manufactured.
    await db.query(`update job_enrollments set normalized_values=normalized_values || '{"optionName":"심화반","paymentAmount":"150000"}' where normalized_values->>'orderRecordKey'='new'`);
    const before = await snapshot();
    assert.equal(before.enrollments.length, 2);
    const original = before.enrollments.find(r => r.normalized_values.orderRecordKey === "old")!;
    const plan = planPaidRoster(before, [newId, extraId]);
    assert.equal(plan.changes.length, 2);
    assert.equal(plan.changes.find(c => c.id === newId)?.kind, "merge");
    await assert.rejects(apply(before, [newId], outsider), /권한/);
    await db.query(`update job_enrollments set normalized_values=normalized_values || '{"memo":"동시 변경"}' where id=$1`, [original.id]);
    await assert.rejects(apply(before, [newId]), /미리보기/);
    assert.equal((await snapshot()).version, before.version);
    await db.query("update job_enrollments set normalized_values=$1::jsonb where id=$2", [JSON.stringify(original.normalized_values), original.id]);
    assert.equal(await apply(await snapshot(), [newId]), jobId); // Extra new student was not selected.
    const after = await snapshot();
    assert.equal(after.enrollments.length, 1);
    const saved = after.enrollments[0];
    assert.deepEqual(saved.normalized_values, { ...original.normalized_values, optionName: "심화반", paymentAmount: "150000.00", orderRecordKey: "new", orderPaymentId: "new-payment" });
    assert.deepEqual(saved.original_values, { ...original.original_values, "옵션명": "심화반", "결제금액": "150000.00" });
    assert.equal(saved.normalized_phone, original.normalized_phone);
    assert.equal(saved.is_extra_participant, true);
    assert.equal(planPaidRoster(after, [newId]).changes.length, 0);
    await db.query("update course_orders set record_key='renamed',product_name='변경된 결제항목',option_name='최종반',payment_amount=170000 where id=$1", [newId]);
    const paymentChange = await snapshot();
    assert.equal(planPaidRoster(paymentChange, [newId]).changes[0].after.productName, "변경된 결제항목");
    await apply(paymentChange, [newId]);
    const paymentSaved = (await snapshot()).enrollments[0];
    assert.deepEqual(paymentSaved.normalized_values, { ...saved.normalized_values, orderRecordKey: "renamed", productName: "변경된 결제항목", optionName: "최종반", paymentAmount: "170000.00" });
    assert.equal(paymentSaved.original_values["주문항목명"], "변경된 결제항목");
    assert.equal(planPaidRoster(await snapshot(), [newId]).changes.length, 0);
    // Restore the fixture key for subsequent refund/re-activation assertions.
    await db.query("update course_orders set record_key='new' where id=$1", [newId]);
    await apply(await snapshot(), [newId]);
    assert.equal((await db.query<{ count: number }>("select count(*)::int count from job_enrollments where job_id=$1 and version=$2", [jobId, before.version])).rows[0].count, 2);
    await assert.rejects(apply(before, [newId]), /미리보기/); // Replay is rejected.
    const fresh = await snapshot();
    await db.query("update course_orders set payment_amount=130000 where id=$1", [extraId]);
    await assert.rejects(apply(fresh, [extraId]), /미리보기/);
    const review = async (s: RosterSnapshot, changes: unknown[], who = actor) => db.query(
      "select apply_paid_roster_review($1,$2,$3::jsonb,$4::jsonb)", [course, who, JSON.stringify(s), JSON.stringify(changes)],
    );
    await db.query("update course_orders set status='주문취소',current_amount=0 where id=$1", [newId]);
    const removalPreview = await snapshot();
    const proposed = planPaidRoster(removalPreview, [extraId]).changes;
    const removal = proposed.find(c => c.kind === "remove")!;
    assert.ok(removal);
    const addition = proposed.find(c => c.kind === "add")!;
    await assert.rejects(review(removalPreview, [removal], outsider), /권한/);
    await assert.rejects(review(removalPreview, [removal, { ...addition, orderId: randomUUID() }]), /주문/);
    assert.deepEqual(await snapshot(), removalPreview); // Entire transaction rolls back, including exclusion.
    await review(removalPreview, [addition]); // Unapproved exclusion remains active.
    const afterAddition = await snapshot();
    const retained = afterAddition.enrollments.find(r => r.normalized_values.orderRecordKey === "new")!;
    assert.equal(retained.normalized_values.refundedAt, undefined);
    await assert.rejects(review(removalPreview, [removal]), /미리보기/);
    const approved = planPaidRoster(afterAddition, []).changes.filter(c => c.kind === "remove");
    assert.equal(approved.length, 1);
    await review(afterAddition, approved); // Exclusion-only update, no paid orders selected.
    const afterRemoval = await snapshot();
    const archived = afterRemoval.enrollments.find(r => r.id === retained.id)!;
    assert.ok(archived.normalized_values.refundedAt);
    assert.equal(archived.normalized_values.refundedBy, actor);
    assert.ok(archived.normalized_values.refundSource);
    for (const [key, value] of Object.entries(retained.normalized_values)) {
      assert.deepEqual(archived.normalized_values[key], key === "groupChatJoined" ? false : value, key);
    }
    assert.deepEqual(archived.original_values, retained.original_values);
    assert.equal(planPaidRoster(afterRemoval, []).changes.length, 0);
    const repaidId = await insert("repaid");
    const reactivationSnapshot = await snapshot();
    const reactivation = planAutomaticPaidRosterSync(reactivationSnapshot);
    assert.equal(reactivation.changes.length, 1);
    assert.equal(reactivation.changes[0].kind, "update");
    assert.equal(reactivation.changes[0].targetId, archived.id);
    await apply(reactivationSnapshot, [repaidId]);
    const reactivated = (await snapshot()).enrollments.find(
      (row) => row.normalized_values.orderRecordKey === "repaid",
    )!;
    assert.equal(reactivated.normalized_values.refundedAt, undefined);
    assert.equal(reactivated.normalized_values.refundedBy, undefined);
    assert.equal(reactivated.normalized_values.refundSource, undefined);
    assert.equal(reactivated.normalized_values.memo, "보존할 메모");
    assert.equal(reactivated.normalized_values.groupChatJoined, false);
    await db.query("update course_orders set status='전액환불',current_amount=0 where id=$1", [extraId]);
    const nextId = await insert("next", "01099990000");
    const mixedSnapshot = await snapshot();
    const mixed = planPaidRoster(mixedSnapshot, [nextId]).changes;
    assert.equal(mixed.filter(c => c.kind === "add").length, 1);
    assert.equal(mixed.filter(c => c.kind === "remove").length, 1);
    await review(mixedSnapshot, mixed);
    const mixedResult = await snapshot();
    assert.ok(mixedResult.enrollments.find(r => r.normalized_values.orderRecordKey === "extra")?.normalized_values.refundedAt);
    assert.equal(mixedResult.enrollments.find(r => r.normalized_values.orderRecordKey === "repaid")?.normalized_values.refundedAt, undefined);
    assert.equal(mixedResult.enrollments.find(r => r.normalized_values.orderRecordKey === "next")?.normalized_values.refundedAt, undefined);
    assert.equal(mixedResult.enrollments.length, 3);
    const beforeWebinarId = await insert("before-webinar", "01033334444", "2026-09-20");
    await apply(await snapshot(), [beforeWebinarId]);
    await db.query("update course_orders set payment_date='2026-09-19' where id=$1", [beforeWebinarId]);
    const beforeWebinarSnapshot = await snapshot();
    const beforeWebinarRemoval = planPaidRoster(beforeWebinarSnapshot, []).changes.find(
      (change) => change.kind === "remove" && change.orderId === beforeWebinarId,
    )!;
    assert.ok(beforeWebinarRemoval);
    await review(beforeWebinarSnapshot, [beforeWebinarRemoval]);
    const beforeWebinarArchived = (await snapshot()).enrollments.find(
      (item) => item.normalized_values.orderRecordKey === "before-webinar",
    )!;
    assert.equal(beforeWebinarArchived.normalized_values.refundSource, "before_webinar_payment");
    const partialRefundId = await insert("partial-refund", "01044445555");
    await apply(await snapshot(), [partialRefundId]);
    await db.query(
      "update course_orders set status='부분환불',refund_amount=20000,current_amount=100000 where id=$1",
      [partialRefundId],
    );
    const partialRefundSnapshot = await snapshot();
    const partialRefundChange = planPaidRoster(partialRefundSnapshot, [partialRefundId]).changes.find(
      (change) => change.kind === "update" && change.orderId === partialRefundId,
    )!;
    assert.ok(partialRefundChange);
    await apply(partialRefundSnapshot, [partialRefundId]);
    const partialRefundSaved = (await snapshot()).enrollments.find(
      (item) => item.normalized_values.orderRecordKey === "partial-refund",
    )!;
    assert.equal(partialRefundSaved.normalized_values.refundedAt, undefined);
    assert.equal(partialRefundSaved.normalized_values.partialRefunded, true);
    assert.equal(partialRefundSaved.normalized_values.paymentAmount, "100000.00");
    // A refund-only approval must persist the source status even with a nonzero amount.
    for (const status of ["환불", "환불 완료", "전액환불", "결제완료 / 환불"]) {
      const markedId = await insert(`marked-${status}`, "01022223333");
      await apply(await snapshot(), [markedId]);
      const stored = (await snapshot()).enrollments.find(row => row.normalized_values.orderRecordKey === `marked-${status}`)!;
      await db.query("update course_orders set status=$1 where id=$2", [status, markedId]);
      const markedSnapshot = await snapshot();
      const changes = planPaidRoster(markedSnapshot, []).changes.filter(isDefaultRosterChange);
      assert.equal(changes.length, 1);
      await review(markedSnapshot, changes);
      const archived = (await snapshot()).enrollments.find(row => row.id === stored.id)!;
      assert.ok(archived.normalized_values.refundedAt);
      assert.deepEqual(archived.original_values, stored.original_values);
      assert.equal(archived.normalized_values.paymentAmount, stored.normalized_values.paymentAmount);
      assert.equal(planPaidRoster(await snapshot(), []).changes.length, 0);
      const count = (await db.query<{ valid_count: number }>("select valid_count from course_jobs where id=$1", [jobId])).rows[0].valid_count;
      assert.equal(count, (await snapshot()).enrollments.filter(row => !row.normalized_values.refundedAt).length);
      // Restore the same order without changing its amount or option.
      await db.query("update course_orders set status='결제완료' where id=$1", [markedId]);
      await apply(await snapshot(), [markedId]);
      const restored = (await snapshot()).enrollments.find(row => row.normalized_values.orderRecordKey === `marked-${status}`)!;
      assert.equal(restored.normalized_values.refundedAt, undefined);
      await db.query("update course_orders set status='환불대기',current_amount=0 where id=$1", [markedId]);
      const pending = await snapshot();
      await assert.rejects(review(pending, [{ ...changes[0], targetId: restored.id }]), /취소·환불/);
      await db.query("update course_orders set status='환불' where id=$1", [markedId]);
      await review(await snapshot(), [{ ...changes[0], targetId: restored.id }]);
    }
    await db.exec("set role authenticated");
    await assert.rejects(snapshot(), /permission denied/);
    await assert.rejects(apply(fresh, [extraId]), /permission denied/);
    await assert.rejects(review(afterRemoval, approved), /permission denied/);
    await db.exec("reset role");
  } finally { await db.close(); }
});

test("전액환불 표시는 기본 반영하고 부분환불·환불대기·요청은 유료 명단에 유지한다", () => {
  for (const status of ["환불", "환불 완료", "전액환불", "결제완료 / 환불"]) {
    const snapshot = state([order("marked", { status })], [enrollment("marked", { memo: "보존" })]);
    const original = structuredClone(snapshot);
    const plan = planPaidRoster(snapshot, []);
    assert.equal(plan.changes.length, 1);
    assert.equal(plan.changes[0].kind, "remove");
    assert.ok(isDefaultRosterChange(plan.changes[0]));
    assert.deepEqual(planAutomaticPaidRosterSync(snapshot).changes, plan.changes);
    assert.deepEqual(snapshot, original);
  }
  const partial = state(
    [order("partial", { status: "결제완료 / 부분환불", payment_amount: 120000, refund_amount: 20000, current_amount: 100000 })],
    [enrollment("partial")],
  );
  const partialPlan = planPaidRoster(partial, ["partial"]);
  assert.equal(partialPlan.changes.length, 1);
  assert.equal(partialPlan.changes[0].kind, "update");
  assert.equal(partialPlan.changes[0].after.paymentAmount, 100000);
  for (const status of ["환불대기", "환불요청", "결제완료"]) {
    assert.equal(planPaidRoster(state([order("pending", { status, current_amount: 0 })], [enrollment("pending")]), []).changes.length, 0);
  }
  assert.equal(isDefaultRosterChange(planPaidRoster(state([], [enrollment("missing")]), []).changes[0]), false);
  for (const status of ["환불대기", "환불요청", "환불취소"]) {
    const pending = order("pending", { status, payment_amount: 120000, refund_amount: 120000, current_amount: 0 });
    assert.deepEqual(planAutomaticPaidRosterSync(state([pending], [enrollment("pending")])).changes, []);
  }
});

test("주문 엑셀을 갱신하면 기존 결제자와 처음 확인된 환불자를 보존하고 반복 가져오기는 중복되지 않는다", async () => {
  const db = new PGlite();
  const actor = randomUUID(), workspace = randomUUID(), course = randomUUID();
  try {
    await installRosterSchema(db);
    await db.query("insert into auth.users values ($1)", [actor]);
    await db.query("insert into workspaces(id,name) values ($1,'워크스페이스')", [workspace]);
    await db.query("insert into workspace_members(workspace_id,user_id) values ($1,$2)", [workspace, actor]);
    const addCourse = (id: string) => db.query("insert into courses values ($1,$2,'강의','2026-09-20 19:00:00+09')", [id, workspace]);
    await addCourse(course);

    const snapshot = async (id: string) => (await db.query<{ result: RosterSnapshot }>(
      "select paid_roster_snapshot($1,$2) as result", [id, actor],
    )).rows[0].result;
    const admin = { async rpc(name: string, input: Record<string, unknown>) {
      assert.equal(input.p_actor_id, actor);
      const params = [input.p_course_id, input.p_actor_id];
      if (name === "paid_roster_snapshot") return { data: await snapshot(String(input.p_course_id)), error: null };
      assert.ok(["replace_matched_course_orders", "apply_paid_roster_review", "apply_paid_roster_changes"].includes(name), name);
      const args = name === "replace_matched_course_orders"
        ? [input.p_file_name, JSON.stringify(input.p_rows), input.p_expected_products, input.p_products, input.p_course_name]
        : [JSON.stringify(input.p_snapshot), JSON.stringify(input.p_changes)];
      const sql = name === "replace_matched_course_orders"
        ? "select replace_matched_course_orders($1,$2,$3,$4::jsonb,$5::text[],$6::text[],$7) as result"
        : `select ${name}($1,$2,$3::jsonb,$4::jsonb) as result`;
      return { data: (await db.query<{ result: string }>(sql, [...params, ...args])).rows[0].result, error: null };
    } } as unknown as Parameters<typeof saveCourseOrders>[0];

    const entry = (id: string, fields: Record<string, string | number> = {}) => ({
      "주문항목명": "강의 - 기본반", "회원명": "같은결제자", "휴대전화번호": "01012345678", "이메일": "payer@example.test",
      "결제ID": id, "주문ID": id, "결제금액": 120000, "현 결제금액": 120000, "환불금액": 0, "환불일": "",
      "주문상태": "결제완료", "결제방법": "카드", "결제일": "2026-09-21", ...fields,
    });
    const upload = async (id: string, rows: Record<string, string | number>[]) => {
      const headers = [...COURSE_ORDER_HEADERS, "주문ID", "결제유형", "주문번호"];
      const bytes = await writeXlsxFile([headers, ...rows.map(row => headers.map(key => row[key] ?? null))]).toBuffer();
      const form = new FormData();
      form.set("file", new File([new Uint8Array(bytes)], "주문.xlsx"));
      const parsed = await readCourseOrderUpload(form);
      const { rows: [course] } = await db.query<{ order_matched_products: string[] }>("select order_matched_products from courses where id=$1", [id]);
      const products = [...new Set(parsed.rows.map(row => row.productName))];
      await saveCourseOrders(admin, id, actor, parsed.fileName, parsed.rows, { expected: course.order_matched_products, products, courseName: null });
    };
    const approve = async (id: string) => {
      const current = await snapshot(id);
      const eligible = current.orders.filter(row => isRosterEligibleOrder(current, row));
      const { changes } = planPaidRoster(current, eligible.map(row => row.id));
      const selected = changes.filter(isDefaultRosterChange);
      if (selected.length) {
        const name = selected.some(change => change.kind === "remove") ? "apply_paid_roster_review" : "apply_paid_roster_changes";
        const operations = selected.map(({ kind, orderId, targetId, removeIds }) => ({ kind, orderId, targetId, removeIds }));
        await admin.rpc(name, { p_course_id: id, p_actor_id: actor, p_snapshot: current, p_changes: operations });
      }
    };
    const full = { 주문상태: "전액환불", 환불금액: 120000, "현 결제금액": 0, 환불일: "2026-09-26" };
    const unseen = entry("never-enrolled", { ...full, 회원명: "신규환불", 휴대전화번호: "01077778888" });
    const unpaid = entry("unpaid", { ...full, 회원명: "미입금", 결제방법: "가상계좌", 환불금액: 0 });
    const pending = entry("pending", { 회원명: "요청만", 주문상태: "환불대기" });
    for (const mode of ["manual", "auto"]) {
      const emptyCourse = randomUUID();
      await addCourse(emptyCourse);
      await upload(emptyCourse, [unseen, unpaid, pending]);
      const apply = () => mode === "auto" ? syncPaidRosterAfterOrderImport(admin, emptyCourse, actor) : approve(emptyCourse);
      await apply();
      const { enrollments } = await snapshot(emptyCourse);
      assert.equal(enrollments.length, 1, "환불만 있는 최초 명단");
      assert.equal(enrollments[0].normalized_values.customerName, "신규환불");
      assert.equal(refundAmount(enrollments[0].normalized_values), 120000);
      assert.ok(refundDate(enrollments[0].normalized_values));
      await upload(emptyCourse, [unseen, unpaid, pending]);
      await apply();
      assert.deepEqual((await snapshot(emptyCourse)).enrollments, enrollments);
      const corrected = { ...unseen, 환불일: "2026-09-27", 결제금액: 125000, 환불금액: 125000 };
      await upload(emptyCourse, [corrected, unpaid, pending]);
      await apply();
      const revised = (await snapshot(emptyCourse)).enrollments;
      assert.equal(revised.length, 1);
      assert.equal(refundAmount(revised[0].normalized_values), 125000);
      assert.equal(new Date(refundDate(revised[0].normalized_values)!).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }), "2026-09-27");
    }

    const secondPurchase = entry("two", { 주문항목명: "강의 - 고급반" });
    const mixedCourse = randomUUID();
    await addCourse(mixedCourse);
    await upload(mixedCourse, [entry("one", full), secondPurchase]);
    await syncPaidRosterAfterOrderImport(admin, mixedCourse, actor);
    await assert.rejects(
      db.query("select replace_matched_course_orders($1,$2,'stale.xlsx','[]','{}',array['other'],null)", [mixedCourse, actor]),
      /Order product selection changed/,
    );
    const firstRoster = (await snapshot(mixedCourse)).enrollments;
    assert.equal(firstRoster.length, 2);
    const firstRefunds = firstRoster.filter(row => refundDate(row.normalized_values));
    assert.equal(firstRefunds.length, 1);
    assert.equal(firstRefunds[0].normalized_values.orderPaymentId, "one");
    assert.ok(refundDate(firstRefunds[0].normalized_values));
    await approve(mixedCourse);
    const bothPurchases = (await snapshot(mixedCourse)).enrollments;
    assert.equal(bothPurchases.length, 2);
    assert.ok(bothPurchases.some(row => row.normalized_values.orderPaymentId === "two" && !refundDate(row.normalized_values)));
    assert.ok(bothPurchases.some(row => row.normalized_values.orderPaymentId === "one" && refundDate(row.normalized_values)));
    // A previously removed enrollment may remain in older roster versions.
    // Reimporting its refund still needs to put it on the current roster.
    await db.query("delete from job_enrollments where id=$1", [bothPurchases.find(row => row.normalized_values.orderPaymentId === "one")!.id]);
    await upload(mixedCourse, [entry("one", full), secondPurchase]);
    await syncPaidRosterAfterOrderImport(admin, mixedCourse, actor);
    const restoredRefunds = (await snapshot(mixedCourse)).enrollments.filter(row => refundDate(row.normalized_values));
    assert.equal(restoredRefunds.length, 1);
    assert.equal(restoredRefunds[0].normalized_values.orderPaymentId, "one");
    await upload(mixedCourse, [entry("one"), secondPurchase]);
    await syncPaidRosterAfterOrderImport(admin, mixedCourse, actor);
    const correctedOrders = (await snapshot(mixedCourse)).enrollments;
    assert.equal(correctedOrders.length, 2);
    assert.ok(correctedOrders.every(row => !refundDate(row.normalized_values)));

    const part = entry("part1", { 회원명: "분할결제자", 휴대전화번호: "01011112222", 결제유형: "분할결제", 주문번호: "split" });
    const second = { ...part, 결제ID: "part2" };
    await upload(course, [entry("one"), secondPurchase, part, second]);
    await approve(course);
    const paid = await snapshot(course);
    assert.equal(paid.enrollments.length, 3);
    const initialPayer = paid.enrollments.find(row => row.normalized_values.orderPaymentId === "one")!;
    await db.query(`update job_enrollments set normalized_values=normalized_values || '{"memo":"운영 메모","hasDifferentStudent":true,"studentName":"실제수강자","groupChatJoined":true}' where id=$1`, [initialPayer.id]);
    const next = [entry("one", { ...full, 주문상태: "결제완료" }), secondPurchase, { ...part, ...full }, second, unseen];
    await upload(course, next);
    await syncPaidRosterAfterOrderImport(admin, course, actor);
    const after = await snapshot(course);
    const active = after.enrollments.filter(row => !refundDate(row.normalized_values));
    const refunds = after.enrollments.filter(row => refundDate(row.normalized_values));
    assert.equal(active.length, 2);
    assert.equal(refunds.length, 2);
    assert.ok(active.some(row => row.normalized_values.orderPaymentId === "two"));
    const partial = active.find(row => row.normalized_values.partialRefunded === true)!;
    assert.equal(Number(partial.normalized_values.paymentAmount), 120000);
    assert.equal(Number(partial.normalized_values.refundAmount), 120000);
    const previous = refunds.find(row => row.normalized_values.orderPaymentId === "one")!;
    assert.equal(previous.normalized_values.memo, "운영 메모");
    assert.equal(previous.normalized_values.studentName, "실제수강자");
    assert.equal(previous.normalized_values.groupChatJoined, false);
    assert.equal(refundAmount(previous.normalized_values), 120000);
    const importedDate = new Date(refundDate(previous.normalized_values)!);
    assert.equal(importedDate.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }), "2026-09-26");
    await upload(course, next);
    await syncPaidRosterAfterOrderImport(admin, course, actor);
    assert.deepEqual((await snapshot(course)).enrollments, after.enrollments);

    await upload(course, [next[0], next[1], { ...part, ...full }, { ...second, ...full }, unseen]);
    await syncPaidRosterAfterOrderImport(admin, course, actor);
    const final = (await snapshot(course)).enrollments;
    const fullyRefunded = final.find(row => row.normalized_values.customerName === "분할결제자")!;
    assert.ok(refundDate(fullyRefunded.normalized_values));
    assert.notEqual(fullyRefunded.normalized_values.partialRefunded, true);
    assert.equal(refundAmount(fullyRefunded.normalized_values), 240000);
    assert.equal(final.filter(row => !refundDate(row.normalized_values)).length, 1);
  } finally { await db.close(); }
});

test("전액 환불·복원은 실수강생, 원래 결제 내역, 명단 집계와 처리 이력을 보존한다", async () => {
  const db = new PGlite();
  const actor = randomUUID(), job = randomUUID(), workspace = randomUUID(), id = randomUUID();
  const payer = { customerName: "결제자", phone: "01011112222", email: "", paymentAmount: "240000", memo: "참여 기록", groupChatJoined: true };
  const student = { hasDifferentStudent: true, studentName: "실수강생", studentPhone: "01033334444" };
  try {
    await installRosterSchema(db);
    await db.query("insert into auth.users values ($1)", [actor]);
    await db.query("insert into workspaces(id,name) values ($1,'검증')", [workspace]);
    await db.query("insert into workspace_members(workspace_id,user_id) values ($1,$2)", [workspace, actor]);
    await db.query("insert into course_jobs(id,workspace_id,name,created_by,latest_version,valid_count) values ($1,$2,'명단',$3,1,1)", [job, workspace, actor]);
    await db.query("insert into job_enrollments(id,job_id,version,source_row_number,normalized_phone,normalized_values) values ($1,$2,1,1,$3,$4)", [id, job, payer.phone, payer]);
    const transition = async (expected: object, refund: object | null, link: object | null, version = 1) =>
      (await db.query<{ vals: Record<string, unknown> }>("select transition_roster_refund($1,$2,$3,$4,$5,$6,$7) vals",
        [job, version, id, actor, expected, refund, link])).rows[0].vals;
    const status = async () => (await db.query("select valid_count,refund_fraction,refund_amount from course_jobs join job_enrollments on job_id=course_jobs.id where job_enrollments.id=$1", [id])).rows[0];
    const refund = { refundFraction: "100%", refundAmount: "240000" };
    const archived = await transition(payer, refund, student);
    assert.equal(archived.groupChatJoined, false);
    assert.equal(archived.refundStudentName, student.studentName);
    assert.equal(archived.refundStudentPhone, student.studentPhone);
    assert.equal(archived.customerName, payer.customerName);
    assert.deepEqual(await status(), { valid_count: 0, refund_fraction: "100%", refund_amount: "240000" });
    await assert.rejects(transition(payer, refund, student));
    await assert.rejects(transition(archived, null, null, 2));
    assert.equal(archived.refundProcessing, undefined);
    const saveDetails = async (expected: object | null, details: object | null, user = actor, at = archived.refundedAt) =>
      (await db.query<{ vals: Record<string, unknown> }>("select save_roster_refund_processing($1,$2,$3,$4,$5,$6) vals",
        [job, id, user, at, expected, details])).rows[0].vals;
    const details = { reason: "수강 일정 변경", method: "계좌이체", bank: "테스트은행", date: "2026-12-08" };
    await assert.rejects(saveDetails(null, details, randomUUID()));
    await assert.rejects(saveDetails(null, details, actor, "2025-01-01"));
    assert.deepEqual((await saveDetails(null, details)).refundProcessing, details);
    await assert.rejects(saveDetails(null, { ...details, reason: "이전 화면에서 수정" }));
    const revised = { ...details, bank: "" };
    assert.deepEqual((await saveDetails(details, revised)).refundProcessing, revised);
    assert.deepEqual(await saveDetails(revised, null), archived);
    const recorded = await saveDetails(null, revised);
    const restored = await transition(recorded, null, null);
    await assert.rejects(saveDetails(revised, details));
    assert.deepEqual(restored, { ...payer, ...student, groupChatJoined: false });
    assert.deepEqual(await status(), { valid_count: 1, refund_fraction: null, refund_amount: null });
    await assert.rejects(transition(archived, null, null));
    const imported = { ...payer, refundedAt: "2026-12-01", refundSource: "order_roster_review", orderStatus: "전액환불",
      orderRefundArchiveOnly: true, paymentAmount: "0", originalPaymentAmount: payer.paymentAmount, refundAmount: payer.paymentAmount };
    await db.query("update job_enrollments set normalized_values=$1 where id=$2", [imported, id]);
    assert.deepEqual(await transition({ ...imported, groupChatJoined: false }, null, null), { ...payer, groupChatJoined: false });
    assert.equal((await db.query<{ n: number }>("select count(*)::int n from audit_logs where entity_id=$1 and event_type in ('course_job.enrollment_refunded','course_job.enrollment_refund_restored')", [job])).rows[0].n, 3);
  } finally {
    await db.close();
  }
});
