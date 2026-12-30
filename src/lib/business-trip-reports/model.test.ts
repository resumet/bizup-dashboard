import assert from "node:assert/strict";
import test from "node:test";

import {
  canManageBusinessTripReport,
  canSetBusinessTripPaymentStatus,
  datedTripDocument,
  saveBusinessTripReportSchema,
} from "./model";
import { BUSINESS_TRIP_REPORT_MAX_BYTES, validateBusinessTripFile } from "./file";
import { overviewRows, receiptTotal, tripDocumentSchema, unusedReceiptImages } from "./document";

test("보고서 재시도에서 사용하지 않는 본인 임시 영수증과 제거된 저장 영수증만 한 번씩 정리한다", () => {
  const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  const actor = id(1), other = id(2);
  const abandoned = `${actor}/${id(10)}`, kept = `${actor}/${id(11)}`;
  const removed = `${other}/${id(12)}`, foreign = `${other}/${id(13)}`;
  const receipt = (image: string) => ({ label: "영수증", image });
  assert.deepEqual(unusedReceiptImages(actor, [receipt(removed), receipt(removed), receipt(kept)], [receipt(kept)],
    [abandoned, abandoned, kept, foreign, `${actor}/../foreign`]), [removed, abandoned]);
});

test("작성일은 한국 시간 기준 저장 당일로 고정하고 수정과 재시도에서는 원본을 유지한다", () => {
  const doc = tripDocumentSchema.parse({
    name: "직원", writtenOn: "2020-01-01", destination: "서울", companions: "",
    from: "2026-12-04", until: "2026-12-05", instructor: "강사", purpose: "강사미팅", otherPurpose: "", receipts: [],
  });
  const saved = datedTripDocument(doc, "2026-12-29T15:00:00Z");
  assert.deepEqual(saved, { ...doc, writtenOn: "2026-12-30" });
  assert.deepEqual(datedTripDocument(doc, "2027-01-01T00:00:00Z", saved), saved);
  assert.equal(datedTripDocument(undefined, "2027-01-01T00:00:00Z", saved), undefined);
});

test("출장개요에 항목별 원화 금액을 합산하고, 과거 보고서는 저장된 총액을 표시한다", () => {
  const receipt = { label: "교통비", image: "00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002" };
  const doc = tripDocumentSchema.parse({
    name: "직원", writtenOn: "2026-12-04", destination: "서울", companions: "",
    from: "2026-12-04", until: "2026-12-04", instructor: "강사", purpose: "강사미팅", otherPurpose: "",
    receipts: [{ ...receipt, amount: 10000 }, { ...receipt, label: "식비", amount: 15000 }],
  });
  assert.deepEqual(overviewRows(doc, receiptTotal(doc.receipts)).at(-1), ["최종 비용", "2건 · 25,000원"]);
  assert.equal(receiptTotal([]), 0);
  assert.deepEqual(overviewRows({ ...doc, receipts: [receipt] }, 12500).at(-1), ["최종 비용", "1건 · 12,500원"]);
  for (const amount of [undefined, -1, 1.5]) {
    assert.equal(tripDocumentSchema.safeParse({ ...doc, receipts: [{ ...receipt, amount }] }).success, false);
  }
});

test("출장보고서 제목과 최종 비용, 지급 상태를 검증한다", () => {
  assert.deepEqual(saveBusinessTripReportSchema.parse({
    title: "부산 파트너사 미팅",
    finalCost: 125000,
    paymentCompleted: false,
  }), {
    title: "부산 파트너사 미팅",
    finalCost: 125000,
    paymentCompleted: false,
  });
  assert.equal(saveBusinessTripReportSchema.safeParse({ title: "", finalCost: -1, paymentCompleted: false }).success, false);
});

test("작성자와 최고관리자만 출장보고서를 수정할 수 있다", () => {
  assert.equal(canManageBusinessTripReport("author", "author", false), true);
  assert.equal(canManageBusinessTripReport("other", "author", false), false);
  assert.equal(canManageBusinessTripReport("super", "author", true), true);
  assert.equal(canManageBusinessTripReport("other", null, false), false);
});

test("비용 지급 상태는 최고관리자만 변경할 수 있다", () => {
  assert.equal(canSetBusinessTripPaymentStatus(false, false, false), true);
  assert.equal(canSetBusinessTripPaymentStatus(false, true, true), true);
  assert.equal(canSetBusinessTripPaymentStatus(false, false, true), false);
  assert.equal(canSetBusinessTripPaymentStatus(false, true, false), false);
  assert.equal(canSetBusinessTripPaymentStatus(true, false, true), true);
  assert.equal(canSetBusinessTripPaymentStatus(true, true, false), true);
});

test("출장보고서 첨부파일 형식과 크기를 제한한다", () => {
  assert.equal(validateBusinessTripFile({
    name: "출장보고서.docx",
    size: 95_000,
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }).extension, "docx");
  assert.throws(() => validateBusinessTripFile({ name: "report.exe", size: 10, type: "application/octet-stream" }), /PDF, Word/);
  assert.throws(() => validateBusinessTripFile({ name: "report.pdf", size: BUSINESS_TRIP_REPORT_MAX_BYTES + 1, type: "application/pdf" }), /50MB/);
});
