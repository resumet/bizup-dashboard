import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { ReconcileOrder, RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { loadSalesFinances } from "./sales-finance";

test("강의별로 환불 후 매출과 결제 실인원을 합산하고 확정·구형·지급 비용 중 해당하는 내역만 사용한다", async () => {
  const source = {
    free: { applicant_count: 0, paid_landing_applicant_count: 0 }, orders: [], imports: [], jobs: [], project: null,
  };
  const rows = [
    { ...source, id: "confirmed", free: { applicant_count: 1100, paid_landing_applicant_count: 420 }, orders: [{ id: "order" }],
      project: { id: "snapshot", confirmedAt: "2026-01-04", costs: [{ name: "유튜브 출연료", amount: 999 }] } },
    { ...source, id: "legacy", imports: [{ id: "import" }],
      project: { id: "old", confirmedAt: "2026-01-04", costs: [
        { name: "유튜브 출연료", amount: 150 }, { name: "광고비", amount: 500 },
        { name: "구글 광고비", amount: 50 }, { name: "광고 집행비", amount: 100 },
      ] } },
    { ...source, id: "current", jobs: [{ id: "job" }] },
    { ...source, id: "missing", free: null },
  ];
  const paid: ReconcileOrder = {
    id: "p1", record_key: "p1", member_name: "회원", phone: "010-1111-2222", email: "", status: "결제완료",
    current_amount: 200, payment_amount: 200, refund_amount: 0, option_name: "", payment_date: "2026-01-03",
  };
  const snapshot: RosterSnapshot = {
    courseName: "강의", webinarDate: "2026-01-02", jobId: null, version: 0, orders: [], enrollments: [],
  };
  const calls = new Map<string, number>();
  const admin = createClient("https://fixture.example", "fixture-key", { global: { fetch: async (input, init) => {
    const url = new URL(String(input));
    const table = url.pathname.split("/").pop()!;
    calls.set(table, 1 + (calls.get(table) ?? 0));
    const query = url.searchParams;
    switch (table) {
      case "courses":
        assert.equal(query.get("workspace_id"), "eq.workspace");
        assert.equal(query.get("workspaces.workspace_members.user_id"), "eq.actor");
        assert.ok(query.get("select")?.includes("workspaces!inner(workspace_members!inner(user_id))"));
        assert.ok(query.get("select")?.includes("free:course_free_students(applicant_count,paid_landing_applicant_count)"));
        return Response.json(rows);
      case "settlement_cost_snapshots":
        return Response.json([
          { settlement_id: "snapshot", category: "YOUTUBE_RS", name: "채널 미상", amount: 120 },
          { settlement_id: "snapshot", category: "META_AD", name: "메타", amount: 0 },
        ]);
      case "course_costs":
        assert.equal(query.get("course_id"), "in.(current,missing)");
        assert.equal(query.get("status"), "eq.PAID");
        assert.equal(query.get("include_in_settlement"), "eq.true");
        assert.equal(query.get("deleted_at"), "is.null");
        return Response.json([
          { course_id: "current", category: "MIGRATED", name: "유튜브 출연료", amount: 100 },
          { course_id: "current", category: "YOUTUBE_FIXED", name: "채널", amount: 10 },
          { course_id: "current", category: "GOOGLE_AD", name: "유튜브광고", amount: 900 },
        ]);
      case "paid_roster_snapshot": {
        const args = JSON.parse(String(init?.body));
        assert.equal(args.p_actor_id, "actor");
        if (args.p_course_id === "legacy") return Response.json(snapshot);
        if (args.p_course_id === "current") return Response.json({ ...snapshot, orders: [{ ...paid, phone: "" }] });
        assert.equal(args.p_course_id, "confirmed");
        return Response.json({ ...snapshot, orders: [
          paid,
          { ...paid, id: "p2", record_key: "p2", status: "부분환불", refund_amount: 50, current_amount: 0 },
          { ...paid, id: "p3", record_key: "p3", phone: "01011115555", status: "결제완료 / 입금대기", current_amount: 50 },
          { ...paid, id: "p4", record_key: "p4", status: "전액환불", current_amount: 0, refund_amount: 200 },
          { ...paid, id: "p5", record_key: "p5", payment_date: "2026-01-01" },
        ], enrollments: [{
          id: "enrolled", original_values: {}, normalized_phone: paid.phone,
          normalized_values: { orderRecordKey: "p1", paymentAmount: 200, phone: paid.phone },
        }] });
      }
      default: throw new Error(table);
    }
  } } });

  const values = await loadSalesFinances(admin, "workspace", "actor", rows.map(row => row.id));
  assert.deepEqual(Object.fromEntries(values), {
    confirmed: { freeStudents: 1100, rosterLandingLeads: 420, paidStudents: 2, revenue: 400, appearanceFee: 0, rsFee: 120, paidAdSpend: 0 },
    legacy: { freeStudents: 0, rosterLandingLeads: 0, paidStudents: 0, revenue: 0, appearanceFee: 150, rsFee: 0, paidAdSpend: 550 },
    current: { freeStudents: 0, rosterLandingLeads: 0, paidStudents: null, revenue: 200, appearanceFee: 110, rsFee: 0, paidAdSpend: 900 },
    missing: { freeStudents: null, rosterLandingLeads: null, paidStudents: null, revenue: null, appearanceFee: null, rsFee: null, paidAdSpend: null },
  });
  assert.deepEqual(Object.fromEntries(calls), { courses: 1, paid_roster_snapshot: 3, settlement_cost_snapshots: 1, course_costs: 1 });
});

test("범위 밖 강의가 섞이면 비용·주문 원본을 요청하기 전에 조회를 중단한다", async () => {
  const admin = createClient("https://fixture.example", "fixture-key", { global: { fetch: async input => {
    assert.equal(new URL(String(input)).pathname, "/rest/v1/courses");
    return Response.json([]);
  } } });
  await assert.rejects(loadSalesFinances(admin, "workspace", "actor", ["foreign"]), /강의 매출 자료/);
});
