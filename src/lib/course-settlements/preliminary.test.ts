import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadPreliminarySettlement } from "./preliminary-server";

test("예비정산은 전체 주문 매출, 지급완료 비용의 실제 부담액, 저장된 강사 배분율을 사용한다", async () => {
  const client = createClient("https://fixture.example", "fixture-key", { global: { fetch: async (input, init) => {
    assert.equal(init?.method, "GET");
    const url = new URL(input.toString());
    assert.equal(url.searchParams.get("course_id"), "eq.course");
    switch (url.pathname.split("/").pop()) {
      case "course_jobs": return Response.json([]);
      case "course_settlement_projects":
        assert.equal(url.searchParams.get("workspace_id"), "eq.workspace");
        return Response.json([{ statement_draft: { instructorRatioPercent: 60 } }]);
      case "course_orders": return Response.json([
        { status: "결제완료", current_amount: 800000, payment_amount: 800000, refund_amount: 0 },
        { status: "부분환불", current_amount: 0, payment_amount: 300000, refund_amount: 100000 },
        { status: "전액환불", current_amount: 0, payment_amount: 500000, refund_amount: 500000 },
      ]);
      case "course_costs":
        assert.equal(url.searchParams.get("status"), "eq.PAID");
        assert.equal(url.searchParams.get("include_in_settlement"), "eq.true");
        assert.equal(url.searchParams.get("deleted_at"), "is.null");
        return Response.json([
          { burden_type: "SHARED", gross_amount: 100000, company_share_amount: 70000, instructor_share_amount: 30000 },
          { burden_type: "INSTRUCTOR", gross_amount: 10000 },
          { burden_type: "COMPANY", gross_amount: 20000 },
        ]);
      default: throw new Error(url.pathname);
    }
  } } });
  const result = await loadPreliminarySettlement(client, "course", "workspace");
  assert.equal(result.totalSales, 1000000);
  assert.equal(result.pgFee, 75000);
  assert.equal(result.novaFee, 30525);
  assert.equal(result.instructorRatioPercent, 60);
  assert.deepEqual(result.costs, { company: 20000, instructor: 10000, shared: 100000, sharedCompany: 70000, sharedInstructor: 30000 });
  assert.equal(result.instructorSupply, Math.round(result.settlementTargetRevenue * 0.6) - 40000);
  assert.equal(result.instructorFinal, result.instructorSupply + Math.round(result.instructorSupply * 0.1));
  assert.equal(result.companyFinal, Math.round(result.settlementTargetRevenue * 0.4) - 90000);
});

test("정산서가 없어도 전체 주문 페이지와 수동 현금을 한 번씩 반영하고 기본 비율을 사용한다", async () => {
  const client = createClient("https://fixture.example", "fixture-key", { global: { fetch: async input => {
    const url = new URL(input.toString());
    switch (url.pathname.split("/").pop()) {
      case "course_jobs": return Response.json([{ id: "job", latest_version: 2 }]);
      case "job_enrollments": return Response.json([{
        id: "manual", normalized_phone: "01011112222", is_manually_added: true,
        normalized_values: { paymentMethod: "현금결제", paymentAmount: "50000" },
      }]);
      case "course_orders": return Response.json(Array.from({ length: url.searchParams.get("offset") === "1000" ? 1 : 1000 }, () => ({
        status: "결제완료", current_amount: 100, payment_amount: 100, refund_amount: 0,
      })));
      default: return Response.json([]);
    }
  } } });
  const result = await loadPreliminarySettlement(client, "course", "workspace");
  assert.equal(result.totalSales, 150100);
  assert.equal(result.manualCashSales, 50000);
  assert.equal(result.instructorRatioPercent, 50);
});
