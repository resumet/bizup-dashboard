import assert from "node:assert/strict";
import test from "node:test";
import { refundProcessingForm, refundProcessingSchema, storedRefundProcessingSchema } from "./refund-processing";

test("기존 환불 정보는 원본으로 비교하고 새 입력란에는 한 줄 사유와 기존 은행을 표시한다", () => {
  const legacy = { reason: "일정\n변경", bank: "테스트은행", method: "계좌이체", date: "2026-12-01" };
  assert.deepEqual(storedRefundProcessingSchema.parse(legacy), legacy);
  assert.deepEqual(refundProcessingForm(legacy), {
    refundType: "", reason: "일정 변경", date: legacy.date, bank: legacy.bank, accountNumber: "",
  });
  assert.equal(refundProcessingSchema.safeParse(legacy).success, false);
});

test("가상계좌와 현금입금 환불에는 은행과 계좌번호가 필요하고 계좌번호의 앞자리 0을 보존한다", () => {
  for (const refundType of ["virtual_account_refund", "cash_deposit_refund"]) {
    const details = { ...refundProcessingForm(), refundType, bank: "테스트은행", accountNumber: "001-234" };
    assert.deepEqual(refundProcessingSchema.parse(details), details);
    for (const patch of [{ bank: " " }, { accountNumber: "" }, { accountNumber: "-" }, { accountNumber: "abc" }]) {
      assert.equal(refundProcessingSchema.safeParse({ ...details, ...patch }).success, false);
    }
  }
});

test("카드 취소는 계좌 없이 저장하고 알 수 없는 유형과 여러 줄 사유는 거부한다", () => {
  const empty = refundProcessingForm();
  assert.deepEqual(refundProcessingSchema.parse(empty), empty);
  const card = { ...empty, refundType: "card_cancel" };
  assert.deepEqual(refundProcessingSchema.parse(card), card);
  for (const patch of [{ bank: "은행" }, { accountNumber: "001" }, { refundType: "기타" }, { reason: "일정\n변경" }]) {
    assert.equal(refundProcessingSchema.safeParse({ ...card, ...patch }).success, false);
  }
});
