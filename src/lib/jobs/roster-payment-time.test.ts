import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadJobEnrollmentRows } from "./server";

const courseId = "11111111-1111-4111-8111-111111111111";
const jobId = "22222222-2222-4222-8222-222222222222";

function fixture(keys: string[], denied = false) {
  const orders = Array.from({ length: 1002 }, (_, i) => ({
    record_key: `order-${String(i).padStart(4, "0")}`,
    payment_completed_at: i === 1001 ? "2026-10-31T00:00:00" : null,
    payment_date: i === 10 ? null : "2026-10-30",
  }));
  const offsets: number[] = [];
  const client = createClient("https://roster.example", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async input => {
      const url = new URL(input.toString());
      const params = url.searchParams;
      if (url.pathname.endsWith("/job_enrollments")) {
        assert.equal(params.get("job_id"), `eq.${jobId}`);
        assert.equal(params.get("version"), "eq.1");
        return Response.json(keys.map((key, i) => ({
          id: String(i), source_row_number: i + 1, normalized_phone: "01012345678",
          normalized_values: { customerName: "같은 결제자", orderRecordKey: key, paymentId: "shared" },
        })));
      }
      assert.ok(url.pathname.endsWith("/course_orders"));
      assert.equal(params.get("select"), "record_key,payment_completed_at,payment_date");
      assert.equal(params.get("course_id"), `eq.${courseId}`);
      assert.equal(params.get("or"), "(payment_completed_at.not.is.null,payment_date.not.is.null)");
      assert.equal(params.get("order"), "record_key.asc");
      const offset = Number(params.get("offset"));
      offsets.push(offset);
      if (denied) return Response.json({ code: "42501", message: "denied" }, { status: 403 });
      const dated = orders.filter(order => order.payment_completed_at || order.payment_date);
      return Response.json(dated.slice(offset, offset + Number(params.get("limit"))));
    } },
  });
  return { client, offsets, orders };
}

test("유료 명단의 정확한 원본 주문에서 최신 결제일시를 읽고 날짜만 있던 결제와 누락값을 구별한다", async () => {
  const { client, offsets, orders } = fixture(["order-1001", "order-0007", "order-0010", "removed", ""]);
  const load = () => loadJobEnrollmentRows(client, jobId, 1, true, courseId);
  const rows = await load();
  assert.deepEqual(rows.map(row => row.paymentCompletedAt), [
    "2026-10-31T00:00:00", "2026-10-30", undefined, undefined, undefined,
  ]);
  assert.deepEqual(offsets, [0, 1000]);
  orders[1001].payment_completed_at = "2026-10-31T15:04:12";
  assert.equal((await load())[0].paymentCompletedAt, "2026-10-31T15:04:12");
});

test("일반 명단과 연결 주문 없는 수기 명단에서는 주문을 조회하지 않는다", async () => {
  const standard = fixture(["order-1000"]);
  await loadJobEnrollmentRows(standard.client, jobId, 1);
  assert.deepEqual(standard.offsets, []);
  const manual = fixture([""]);
  await loadJobEnrollmentRows(manual.client, jobId, 1, true, courseId);
  assert.deepEqual(manual.offsets, []);
});

test("주문 결제일시 권한 오류를 명단 조회 오류로 전달한다", async () => {
  const { client } = fixture(["order-1000"], true);
  await assert.rejects(loadJobEnrollmentRows(client, jobId, 1, true, courseId), /주문 결제일시 조회 실패: 42501/);
});
