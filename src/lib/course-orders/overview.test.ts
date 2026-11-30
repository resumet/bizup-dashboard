import assert from "node:assert/strict";
import test from "node:test";
import { hasActualPayment, isAwaitingDeposit, summarizeCourseOrderOverview } from "./filter";
import type { CourseOrder } from "./types";

function order(status: string, paymentAmount: number, currentAmount: number, refundAmount = 0): CourseOrder {
  return { productName: "강의", optionName: "기본반", memberName: "테스트", phone: "", email: "",
    paymentAmount, currentAmount, refundAmount, status, paymentMethod: "", rs: "", adMedia: "",
    inflowType: "", paymentId: "", orderId: "", paymentDate: "2026-09-20", refundDate: "" };
}

test("실제결제는 결제 잔액이 있는 주문과 입금이 확인된 분할결제를 포함한다", () => {
  const paid = order("결제완료", 1000, 1000);
  const partial = order("부분환불", 1000, 0, 200);
  const split = order("입금 대기 / 결제 완료", 700, 200);
  const rows = [
    paid, partial, split, order("결제완료 / 입금대기", 700, 0),
    order("입금대기", 500, 500), order("전액환불", 300, 0, 300),
    order("부분환불", 1000, 0, 1000), order("환불대기", 200, 200),
    order("취소", 1000, 0), order("결제완료", 0, 0),
  ];
  assert.deepEqual(rows.filter(hasActualPayment), [paid, partial, split]);
  assert.ok(isAwaitingDeposit(split));
});

test("전체 주문 요약은 상태별 건수와 원본 금액을 집계하고 부분환불·분할결제를 포함한다", () => {
  const rows = [
    order(" 결제완료 ", 1000, 1000), order("입금 대기", 500, 0),
    order("결제완료 / 입금대기", 700, 200), order("부분환불", 1000, 800, 200),
    order("전액환불", 300, 0, 300), order("입금대기취소", 900, 0),
    order("환불대기", 200, 200),
  ];
  assert.deepEqual(summarizeCourseOrderOverview(rows), { count: 7, completedCount: 1, partialRefundCount: 1,
    awaitingDepositCount: 2, refundedCount: 1, currentAmount: 1000, partialRefundCurrentAmount: 800,
    totalRevenueAmount: 1800, awaitingDepositAmount: 1200, refundAmount: 500 });
});

test("현 결제금액은 결제완료 건만 원본 현 결제금액으로 합산한다", () => {
  const summary = summarizeCourseOrderOverview([
    order("결제완료", 2000, 1000.1), order(" 결제 완료 ", 900, 500.2),
    order("입금대기", 5000, 5000), order("결제완료 / 입금대기", 6000, 6000),
    order("부분환불", 7000, 7000), order("환불대기", 8000, 8000), order("", 9000, 9000),
  ]);
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.partialRefundCount, 1);
  assert.equal(summary.currentAmount, 1500.3);
  assert.equal(summary.partialRefundCurrentAmount, 7000);
  assert.equal(summary.totalRevenueAmount, 8500.3);
});

test("환불 건수는 전액환불만 포함하고 부분환불은 별도 집계한다", () => {
  const rows = [order("환불완료", 100, 0), order("처리완료", 100, 50, 50),
    { ...order("처리완료", 100, 0), refundDate: "2026-09-16" },
    order("입금대기 / 부분환불", 100, 0, 10), order("환불취소", 100, 100)];
  const summary = summarizeCourseOrderOverview(rows);
  assert.equal(summary.refundedCount, 1);
  assert.equal(summary.partialRefundCount, 1);
  assert.equal(summary.awaitingDepositCount, 1);
  assert.equal(summary.refundAmount, 60);
});

test("빈 명단과 소수 금액을 정확하게 표시할 수 있도록 집계한다", () => {
  assert.deepEqual(summarizeCourseOrderOverview([]), { count: 0, completedCount: 0, partialRefundCount: 0,
    awaitingDepositCount: 0, refundedCount: 0, currentAmount: 0, partialRefundCurrentAmount: 0,
    totalRevenueAmount: 0, awaitingDepositAmount: 0, refundAmount: 0 });
  const summary = summarizeCourseOrderOverview([order("입금대기", 0.1, 0.1, 0.1), order("입금대기", 0.2, 0.2, 0.2)]);
  assert.equal(summary.currentAmount, 0);
  assert.equal(summary.awaitingDepositAmount, 0.3);
  assert.equal(summary.refundAmount, 0.3);
});
