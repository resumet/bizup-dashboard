import assert from "node:assert/strict";
import test from "node:test";
import { checkErpDates, checkErpId, checkErpProducts, reviewErpOrders } from "./erp-preview";
import { toOrderRecord } from "./server";
import type { RosterSnapshot } from "./reconcile-roster";
import type { CourseOrder } from "./types";

const order: CourseOrder = {
  memberName: "테스트", productName: "강의 A", optionName: "", email: "", phone: "",
  status: "결제완료", paymentAmount: 500, currentAmount: 500, refundAmount: 0, paymentId: "pay-A",
  orderId: "order-A", paymentMethod: "카드", rs: "", adMedia: "", inflowType: "",
  paymentDate: "2026-11-20", paymentCompletedAt: "2026-11-20T15:00:00", refundDate: "",
};
const snapshot: RosterSnapshot = { courseName: "강의 A", webinarDate: "", jobId: null, version: 0,
  enrollments: [], orders: [{ ...toOrderRecord({ ...order, orderId: "past", paymentId: "previous", productName: "다른 기수" }), id: "past" }] };

test("ERP 미리보기는 선택한 상품만 비교하고 조회 범위 밖의 주문을 제외 대상으로 표시하지 않는다", () => {
  const preview = reviewErpOrders(snapshot, [order], [order.productName]);
  assert.deepEqual(preview.counts, { 추가: 1, 변경: 0, 제외: 0, 유지: 0 });
  assert.equal(preview.changes.length, 1);
  const updated = { ...snapshot, version: 5 };
  assert.notEqual(reviewErpOrders(updated, [order], [order.productName]).token, preview.token);
});

test("ERP 입력은 실제 존재하는 날짜와 유효한 구간, 상품, 미리보기 ID만 허용한다", () => {
  assert.deepEqual(checkErpDates("2024-02-29", "2024-02-29"), { startDate: "2024-02-29", endDate: "2024-02-29" });
  for (const value of ["2026-02-29", "2026-13-01", "2026-1-1", null]) {
    assert.throws(() => checkErpDates(value, "2026-12-13"));
  }
  assert.throws(() => checkErpDates("2026-12-14", "2026-12-13"));
  assert.deepEqual(checkErpProducts(["상품", "상품"]), ["상품"]);
  assert.throws(() => checkErpProducts([]));
  assert.throws(() => checkErpProducts(["  "]));
  assert.throws(() => checkErpId("arbitrary"));
});
