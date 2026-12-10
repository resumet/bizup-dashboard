import assert from "node:assert/strict";
import test from "node:test";
import type { ReconcileEnrollment, ReconcileOrder, RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { buildClosingPayerIndex } from "./closing-report-payers";

const phone = "01012340001";
const otherPhone = "01012340002";
function order(key: string, fields: Partial<ReconcileOrder> = {}): ReconcileOrder {
  return { id: key, record_key: key, member_name: "", phone, email: "", option_name: "", status: "결제완료",
    payment_amount: 1000, refund_amount: 0, current_amount: 1000, payment_date: "2026-12-01", ...fields };
}
function enrollment(number: string, values: Record<string, unknown>): ReconcileEnrollment {
  return { id: number, source_row_number: 1, normalized_phone: number, normalized_values: values,
    original_values: {}, student_id: null, is_extra_participant: false, is_manually_added: true };
}
function snapshot(orders: ReconcileOrder[], enrollments: ReconcileEnrollment[] = []): RosterSnapshot {
  return { courseName: "", webinarDate: "2026-12-01", version: 1, jobId: null, orders, enrollments };
}

test("한 사람의 여러 주문과 수동 결제를 합치고 같은 주문과 수강생 명단으로 매출을 다시 더하지 않는다", () => {
  const split = order("split", { status: "결제완료 / 입금대기", payment_amount: 700, current_amount: 200.1 });
  const index = buildClosingPayerIndex(snapshot([
    order("paid", { current_amount: 500.2 }), order("partial", { status: "부분환불", refund_amount: 100, current_amount: 0 }), split, split,
  ], [
    enrollment(phone, { orderRecordKey: "paid", paymentAmount: "1,000" }),
    enrollment(phone, { orderRecordKey: "split", paymentAmount: "700", email: "contact@example.test" }),
    enrollment(phone, { paymentAmount: "1,200" }),
    enrollment(phone, { paymentAmount: "0" }),
    { ...enrollment(otherPhone, { paymentAmount: "700", orderRecordKey: "split", refundedAt: "2026-12-03" }), is_extra_participant: true },
  ]));
  assert.deepEqual(index.revenueByPayer, new Map([[phone, 2800.3]]));
  assert.equal(index.resolve(" +82 10-1234-0001 ", null), phone);
  assert.equal(index.resolve(null, " CONTACT@example.test "), phone);
  assert.equal(index.resolve(otherPhone, null), null);
});

test("전액환불과 무효·미입금 주문을 제외하고 환불 요청은 기존 유료 명단에 기록된 잔액만 반영한다", () => {
  const index = buildClosingPayerIndex({
    ...snapshot([
      order("pending-refund", { status: "환불 요청" }),
      order("partial", { email: "private@example.test" }),
      order("full", { status: "전액환불", current_amount: 0, refund_amount: 1000 }),
      order("manual-refund"), order("before", { payment_date: "2026-11-30" }),
      order("superseded"), order("pending", { status: "입금대기" }),
    ], [
      enrollment(phone, { orderRecordKey: "pending-refund", paymentAmount: "400" }),
      enrollment(phone, { orderRecordKey: "pending-refund", paymentAmount: 400, email: "request@example.test" }),
      enrollment(phone, { orderRecordKey: "partial", paymentAmount: 600, partialRefunded: true, refundedAt: "2026-12-02" }),
      enrollment(phone, { orderRecordKey: "full", paymentAmount: 1000 }),
      enrollment(phone, { orderRecordKey: "manual-refund", refundedAt: "2026-12-02" }),
      enrollment(phone, { orderRecordKey: "pending", paymentAmount: 1000 }),
      enrollment(phone, { orderRecordKey: "superseded", paymentAmount: 1000 }),
    ]),
    supersededOrderKeys: ["superseded"],
  });
  assert.deepEqual(index.revenueByPayer, new Map([[phone, 1000]]));
  assert.equal(index.resolve(null, "request@example.test"), phone);
  assert.equal(index.resolve(null, "private@example.test"), phone);
});

test("이메일 단독 주문과 정정된 번호를 연결하고 여러 결제자가 공유하는 이메일만 단독 매칭에서 제외한다", () => {
  const corrected = "01012340003";
  const group = "family@example.test";
  const index = buildClosingPayerIndex(snapshot([
    order("one", { phone: phone + " / " + corrected, email: group + " / private@example.test" }),
    order("two", { phone: otherPhone, email: group }),
    order("three", { phone: corrected, email: "old@example.test" }),
    order("four", { phone: "", email: "old@example.test / alias@example.test" }),
    order("ambiguous", { phone: "", email: group }),
    order("only-email", { phone: "", email: "alone@example.test" }),
  ]));
  assert.deepEqual(index.revenueByPayer, new Map([[phone, 3000], [otherPhone, 1000], ["alone@example.test", 1000]]));
  assert.equal(index.resolve(null, group), null);
  assert.equal(index.resolve(otherPhone, group), otherPhone);
  assert.equal(index.resolve(corrected, null), phone);
  assert.equal(index.resolve(null, " ALIAS@example.test "), phone);
  assert.equal(index.resolve(null, "private@example.test"), phone);
  assert.equal(index.resolve(null, "alone@example.test"), "alone@example.test");
  assert.equal(index.resolve(null, null), null);
});

test("일부가 환불되고 다른 회차가 입금 대기이면 실수납액을 넘기지 않고 미기재 시 환불 후 잔액을 쓴다", () => {
  const fields = { status: "부분환불 / 입금대기", payment_amount: 100, refund_amount: 10 };
  const index = buildClosingPayerIndex(snapshot([
    order("split", { ...fields, current_amount: 50 }), order("partial", { ...fields, current_amount: 0 }),
  ]));
  assert.deepEqual(index.revenueByPayer, new Map([[phone, 140]]));
});

test("기존 엑셀 명단의 결제ID와 주문항목명이 같으면 동일 주문 한 건으로 연결한다", () => {
  const index = buildClosingPayerIndex(snapshot([
    order("one", { payment_id: "same-basket", product_name: "기본반", current_amount: 750 }),
    order("two", { payment_id: "same-basket", product_name: "심화반", status: "전액환불", refund_amount: 1000 }),
  ], [
    { ...enrollment(phone, { paymentId: "same-basket", paymentAmount: 1000, email: "basic@example.test" }),
      original_values: { 주문항목명: "기본반" }, is_manually_added: false },
    enrollment(otherPhone, { orderPaymentId: "same-basket", productName: "심화반", paymentAmount: 1000 }),
  ]));
  assert.deepEqual(index.revenueByPayer, new Map([[phone, 750]]));
  assert.equal(index.resolve(null, "basic@example.test"), phone);
  assert.equal(index.resolve(otherPhone, null), null);
});

test("수동 부분환불은 신청서에 기록한 잔액으로 계산하고 전액환불로 바뀐 주문은 제외한다", () => {
  const application = { refundedAt: "2026-12-05", refundPaymentAmount: "900", refundFraction: "1/3", refundAmount: "300" };
  const index = buildClosingPayerIndex(snapshot([order("partial"), order("full", { phone: otherPhone })], [
    enrollment(phone, { ...application, paymentAmount: "1,000", orderRecordKey: "partial" }),
    enrollment(phone, { ...application, refundFraction: "2/3", refundAmount: "600" }),
    enrollment(otherPhone, { ...application, orderRecordKey: "full", partialRefunded: true, refundFraction: "100%", refundAmount: "900" }),
  ]));
  assert.deepEqual(index.revenueByPayer, new Map([[phone, 900]]));
  assert.equal(index.resolve(otherPhone, null), null);
});
