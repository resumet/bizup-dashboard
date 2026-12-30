import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateNova,
  type MonthlyOrder,
  settlementPeriods,
  summarizeFlow,
} from "./monthly-flow";

const order: MonthlyOrder = {
  course_id: "a",
  courses: {
    name: "강의",
    instructor_name: "강사",
    cohort: 1,
    free_webinar_at: "2026-11-29T10:30:00Z",
  },
  payment_date: "2026-11-30",
  payment_completed_at: "2026-12-01T00:00:00",
  refund_date: null,
  payment_amount: 1000000,
  refund_amount: 0,
  current_amount: 1000000,
  status: "결제완료",
};

test("December receipts include older webinars and use completion date before order date", () => {
  const result = estimateNova("2026-12", [
    order,
    { ...order, status: "입금대기" },
    { ...order, payment_completed_at: "2027-01-01T00:00:00" },
  ]);
  assert.equal(result?.amount, 894475);
  assert.equal(result?.rows.length, 1);
  assert.equal(estimateNova("2026-11", [order]), null);
});

test("deduct refunds in their own month, without subtracting the same refund twice", () => {
  const partial = {
    ...order,
    status: "부분환불",
    current_amount: 700000,
    refund_amount: 300000,
    refund_date: "2027-01-01",
  };
  assert.equal(estimateNova("2026-12", [partial])?.rows[0].tossSales, 1000000);
  assert.equal(estimateNova("2027-01", [partial])?.rows[0].tossSales, -300000);
  assert.equal(
    estimateNova("2026-12", [{ ...partial, refund_date: "2026-12-31" }])
      ?.rows[0].tossSales,
    700000,
  );
  assert.equal(
    estimateNova("2026-12", [
      {
        ...partial,
        refund_date: "2026-12-31",
        refund_amount: 1000000,
        status: "전액환불",
      },
    ])?.amount,
    0,
  );
});

test("January settlement uses December revenue and November KST webinars", () => {
  assert.deepEqual(settlementPeriods("2027-01"), {
    month: "2027-01",
    sales: "2026-12",
    webinar: "2026-11",
    next: "2027-02",
    start: "2026-11-01T00:00:00+09:00",
    end: "2026-12-01T00:00:00+09:00",
  });
  assert.equal(settlementPeriods("2026-13"), null);
  assert.equal(settlementPeriods("2026-12")?.next, "2027-01");
});

test("paid status is independent of confirmation and does not remove expenses", () => {
  assert.deepEqual(
    summarizeFlow(100, [
      { amount: 70, confirmed: false, paid: true },
      { amount: 60, confirmed: true, paid: false },
      { amount: -10, confirmed: true, paid: false },
    ]),
    {
      confirmed: 50,
      estimated: 70,
      unpaid: 50,
      missing: 0,
      total: 120,
      difference: -20,
    },
  );
});

test("missing amounts block the net calculation, zero does not", () => {
  assert.equal(summarizeFlow(null, []).difference, null);
  assert.equal(summarizeFlow(0, []).difference, 0);
  assert.equal(
    summarizeFlow(100, [{ amount: null, paid: false, confirmed: false }])
      .difference,
    null,
  );
});
