import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { adCostAmounts, adOperationAmount } from "./internal-ad";
import { loadInternalAdSpend } from "./server";
import { parseCourseCostInput } from "./calculation";

function cost(code: string, grossAmount: number, linked = false) {
  return parseCourseCostInput({ categoryCode: code, name: code, grossAmount, managerName: "담당자",
    burdenType: "COMPANY", status: "PLANNED", calculationDetails: linked ? { kind: "INTERNAL_AD", version: 1 } : null });
}

test("광고비와 집행비는 수동 분할 입력분을 차감하고 자동 항목을 중복 계산하지 않는다", () => {
  const spend = { google: 100000, meta: 200000 };
  const rows = [cost("GOOGLE_AD", 20000), cost("GOOGLE_AD", 80000, true), cost("AD_OPERATION", 1000)];
  assert.equal(adOperationAmount(300000), 49500);
  assert.deepEqual(adCostAmounts(rows, spend), { GOOGLE_AD: 80000, META_AD: 200000, AD_OPERATION: 48500 });
  assert.deepEqual(adCostAmounts(rows, null), { GOOGLE_AD: null, META_AD: null, AD_OPERATION: 15500 });
  assert.equal(adCostAmounts([], null).AD_OPERATION, null);
  assert.equal(adOperationAmount(103), 17);
});

test("내부광고 연결이 있는 강의의 어제까지 일별 매체비를 모든 페이지에서 읽는다", async () => {
  const client = createClient("https://fixture.example", "fixture-key", { global: { fetch: async input => {
    const url = new URL(input.toString());
    const q = url.searchParams;
    if (url.pathname.endsWith("ad_performance_dashboards")) {
      assert.equal(q.get("workspace_id"), "eq.workspace");
      assert.equal(q.get("service_scope"), "eq.bizup");
      return Response.json(q.get("course_id") === "eq.course" ? [{ id: "dashboard" }] : []);
    }
    assert.equal(q.get("dashboard_id"), "eq.dashboard");
    assert.match(q.get("metric_date") ?? "", /^lt\.\d{4}-\d\d-\d\d$/u);
    return Response.json(Array.from({ length: q.get("offset") === "500" ? 1 : 500 }, () => ({ google_spend: 100, meta_spend: 20 })));
  } } });
  assert.deepEqual(await loadInternalAdSpend(client, "workspace", "course"), { google: 50100, meta: 10020 });
  assert.equal(await loadInternalAdSpend(client, "workspace", "unlinked"), null);
});
