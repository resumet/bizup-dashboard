import assert from "node:assert/strict";
import test from "node:test";
import { calculateSalesMetrics, type SalesMetricInputs } from "./sales-metrics";

const inputs: SalesMetricInputs = {
  freeStudents: 1_500, revenue: 3_000_000, paidStudents: 25, liveAttendees: 300,
  adSpend: 900_000, appearanceFee: 200_000, rsFee: 100_000,
  adLeads: 1_000, landingLeads: 600, chatMembers: 200,
};

test("단가는 광고비로, 투입비 대비 매출은 세 가지 비용의 합으로 계산한다", () => {
  const metrics = calculateSalesMetrics(inputs);
  assert.deepEqual(
    [metrics.adLeadCost, metrics.landingLeadCost, metrics.chatMemberCost],
    [900, 1_500, 4_500],
  );
  assert.deepEqual(
    [metrics.adLivePercent, metrics.landingLivePercent, metrics.chatLivePercent],
    [30, 50, 150],
  );
  assert.equal(metrics.totalSpend, 1_200_000);
  assert.equal(metrics.revenueToSpendPercent, 250);
});

test("출연료 미확인과 출연료 0원을 구분하고 독립 지표는 계속 산정한다", () => {
  const missing = calculateSalesMetrics({ ...inputs, appearanceFee: null });
  assert.equal(missing.totalSpend, null);
  assert.equal(missing.revenueToSpendPercent, null);
  assert.equal(missing.adLeadCost, 900);
  const zero = calculateSalesMetrics({ ...inputs, appearanceFee: 0 });
  assert.equal(zero.totalSpend, 1_000_000);
  assert.equal(zero.revenueToSpendPercent, 300);
});

test("모수가 없으면 산정할 수 없고 분자가 0이면 유효한 0을 표시한다", () => {
  const metrics = calculateSalesMetrics({
    ...inputs, adLeads: null, landingLeads: 0, liveAttendees: 0, adSpend: 0, revenue: 0,
  });
  assert.equal(metrics.adLeadCost, null);
  assert.equal(metrics.landingLeadCost, null);
  assert.equal(metrics.adLivePercent, null);
  assert.equal(metrics.landingLivePercent, null);
  assert.equal(metrics.chatMemberCost, 0);
  assert.equal(metrics.chatLivePercent, 0);
  assert.equal(metrics.revenueToSpendPercent, 0);
  assert.equal(calculateSalesMetrics({ ...inputs, adSpend: 0, appearanceFee: 0, rsFee: 0 }).revenueToSpendPercent, null);
});
