import assert from "node:assert/strict";
import test from "node:test";

import { summarizePaidRoster } from "./paid-roster-summary";
import type { RosterRow } from "./types";

function row(
  id: string,
  phone: string,
  optionName: string,
  paymentAmount: string,
  email = "",
): RosterRow {
  return {
    id,
    sourceRowNumber: Number(id),
    normalizedPhone: phone,
    isDuplicate: false,
    groupChatJoined: false,
    isExtraParticipant: false,
    isManuallyAdded: false,
    memo: "",
    values: {
      courseName: "강의",
      optionName,
      customerName: `결제자 ${id}`,
      email,
      phone,
      referrer: "",
      source: "",
      adMedia: "",
      paymentAmount,
    },
  };
}

test("유료수강생 요약은 결제자를 중복 제외하고 결제 건 금액은 모두 합산한다", () => {
  const summary = summarizePaidRoster([
    row("1", "01012345678", "기본반", "100000"),
    row("2", "01012345678", "기본반", "50000"),
    row("3", "01012345678", "심화반", "200000"),
    row("4", "01099998888", "기본반", "300000"),
  ]);

  assert.equal(summary.payerCount, 2);
  assert.equal(summary.paymentAmount, 650000);
  assert.equal(summary.partialRefundPayerCount, 0);
  assert.equal(summary.partialRefundAmount, 0);
  assert.deepEqual(summary.options, [
    { optionName: "기본반", payerCount: 2 },
    { optionName: "심화반", payerCount: 1 },
  ]);
});

test("전화번호가 없으면 이메일로 중복 제외하고 연락처가 없으면 각 행을 센다", () => {
  const summary = summarizePaidRoster([
    row("1", "", "", "3490000.50", " PAYER@example.com "),
    row("2", "", "", "0", "payer@example.com"),
    row("3", "", "", "잘못된 금액"),
    row("4", "", "", "100"),
  ]);

  assert.equal(summary.payerCount, 3);
  assert.equal(summary.paymentAmount, 3490100.5);
  assert.deepEqual(summary.options, [
    { optionName: "옵션 없음", payerCount: 3 },
  ]);
});

test("현금결제자는 기존 결제자 기준으로 중복 제외하고 복합 결제도 포함한다", () => {
  const cash = (value: RosterRow, method: string) => ({ ...value, values: { ...value.values, paymentMethod: method } });
  const summary = summarizePaidRoster([
    cash(row("1", "01012345678", "기본반", "100000"), "현금결제"),
    cash(row("2", "01012345678", "심화반", "200000"), " 현금결제 / 신용카드 "),
    cash(row("3", "01099998888", "기본반", "100000"), "신용카드"),
    cash(row("4", "", "기본반", "100000", " PAYER@example.com "), "현금결제"),
    cash(row("5", "", "심화반", "200000", "payer@example.com"), "현금결제"),
    cash(row("6", "01077778888", "기본반", "100000"), "무통장입금"),
  ]);
  assert.equal(summary.cashPayerCount, 2);
  assert.equal(summary.cashReceiptMissingCount, 2);
  assert.equal(summary.cashPaymentAmount, 600000);
  assert.equal(summary.payerCount, 4);
  assert.equal(summary.paymentAmount, 800000);
});

test("현금영수증이 한 건이라도 미발행인 결제자만 집계한다", () => {
  const issued = row("1", "01012345678", "기본반", "30000");
  Object.assign(issued.values, { paymentMethod: "현금결제", cashReceiptIssued: true, cashReceiptNumber: "000123" });
  const pending = row("2", issued.normalizedPhone, "심화반", "50000");
  pending.values.paymentMethod = "현금입금";
  assert.equal(summarizePaidRoster([issued]).cashReceiptMissingCount, 0);
  assert.equal(summarizePaidRoster([issued, pending]).cashReceiptMissingCount, 1);
});

test("결제방법이 미입력이거나 현금결제자가 없으면 0명을 반환한다", () => {
  assert.equal(summarizePaidRoster([]).cashPayerCount, 0);
  assert.equal(summarizePaidRoster([row("1", "01012345678", "기본반", "100000")]).cashPayerCount, 0);
});

test("부분환불자는 전체 결제자와 매출에 포함하면서 별도 인원과 남은 매출을 집계한다", () => {
  const partial = row("2", "01099998888", "심화반", "70000");
  partial.values.partialRefunded = true;
  partial.values.originalPaymentAmount = "100000";
  partial.values.refundAmount = "30000";
  const summary = summarizePaidRoster([
    row("1", "01012345678", "기본반", "200000"),
    partial,
  ]);
  assert.equal(summary.payerCount, 2);
  assert.equal(summary.paymentAmount, 270000);
  assert.equal(summary.partialRefundPayerCount, 1);
  assert.equal(summary.partialRefundAmount, 70000);
});

test("환불 기록이 있는 기존 명단에서 전액환불은 제외하고 부분환불은 남은 매출로 집계한다", () => {
  const full = row("1", "01012345678", "기본반", "200000");
  full.values.refundedAt = "2026-12-01";
  full.values.paymentMethod = "현금결제";
  const partial = row("2", "01099998888", "심화반", "70000");
  partial.values.refundedAt = "2026-12-02";
  partial.values.refundSource = "partial_refund";
  assert.deepEqual(summarizePaidRoster([full, partial]), {
    payerCount: 1, cashPayerCount: 0, cashReceiptMissingCount: 0, paymentAmount: 70000,
    cashPaymentAmount: 0, refundedPayerCount: 2, refundAmount: 0, missingRefundAmountCount: 2,
    partialRefundPayerCount: 1, partialRefundAmount: 70000,
    options: [{ optionName: "심화반", payerCount: 1 }],
  });
});

test("전액·부분환불이 겹치는 결제자는 한 명으로 세고 환불액과 남은 현금입금액을 구분한다", () => {
  const partial = row("1", "01012345678", "A", "70000.50");
  Object.assign(partial.values, { paymentMethod: "현금입금", partialRefunded: true, refundAmount: "30000.25" });
  const full = row("2", "01012345678", "B", "90000");
  Object.assign(full.values, { refundedAt: "2026-12-02", refundAmount: 90000, refundSource: "order_roster_review", paymentMethod: "현금결제" });
  const excluded = row("3", "01099998888", "B", "100000");
  Object.assign(excluded.values, { refundedAt: "2026-12-02", refundSource: "before_webinar_payment" });
  const cancelled = row("4", "01055556666", "B", "50000");
  Object.assign(cancelled.values, { refundedAt: "2026-12-02", refundSource: "order_roster_review" });
  const summary = summarizePaidRoster([full, partial, excluded, cancelled]);
  assert.equal(summary.refundedPayerCount, 1);
  assert.equal(summary.refundAmount, 120000.25);
  assert.equal(summary.missingRefundAmountCount, 0);
  assert.equal(summary.cashPayerCount, 1);
  assert.equal(summary.cashPaymentAmount, 70000.50);
  assert.equal(summary.paymentAmount, 70000.50);
});
