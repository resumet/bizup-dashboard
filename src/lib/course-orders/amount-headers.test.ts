import assert from "node:assert/strict";
import test from "node:test";
import writeXlsxFile from "write-excel-file/node";
import { readCourseOrderUpload, toOrderRecord } from "./server";

async function upload(paymentHeader: string, currentHeader: string, currentAmount: number | string) {
  const sheet = [
    ["주문항목명", "회원명", "휴대전화번호", "이메일", "결제ID", "주문상태", paymentHeader, "환불금액", "결제방법", "RS", currentHeader, "결제일", "환불일", "트래킹 광고 매체", "트래킹 유입 구분"],
    ["테스트 강의", "수강생", "", "", "payment-1", "부분환불", "120,000원", 30000, "카드", "", currentAmount, "2026-12-01", "2026-12-02", "", ""],
    ["테스트 강의", "수강생", "", "", "payment-2", "전액환불", 80000, 80000, "카드", "", 0, "2026-12-01", "2026-12-02", "", ""],
  ];
  const form = new FormData();
  const bytes = await writeXlsxFile(sheet).toBuffer();
  form.set("file", new File([new Uint8Array(bytes)], "orders.xlsx"));
  return readCourseOrderUpload(form);
}

test("G열과 K열의 기존·신규 이름을 독립적으로 인식해 같은 금액으로 저장한다", async () => {
  for (const paymentHeader of ["결제금액", "주문금액"]) {
    for (const currentHeader of ["현 결제금액", "매출금액"]) {
      const { rows } = await upload(paymentHeader, currentHeader, 90000);
      const amounts = rows.map(toOrderRecord).map(row => [row.payment_amount, row.refund_amount, row.current_amount]);
      assert.deepEqual(amounts, [[120000, 30000, 90000], [80000, 80000, 0]], `${paymentHeader} / ${currentHeader}`);
    }
  }
});

test("새 양식의 금액 오류는 파일의 실제 열 이름으로 안내한다", async () => {
  await assert.rejects(upload("주문금액", "매출금액", "오류"), /2행 매출금액/);
});
