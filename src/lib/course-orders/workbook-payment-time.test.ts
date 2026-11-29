import assert from "node:assert/strict";
import test from "node:test";
import writeXlsxFile from "write-excel-file/node";
import { readCourseOrderUpload } from "./server";

test("실제 엑셀의 결제완료일시 셀을 한국 시각으로 읽고 자정과 초를 보존한다", async () => {
  const headers = [
    "주문항목명", "회원명", "휴대전화번호", "이메일", "결제금액", "환불금액", "현 결제금액",
    "주문상태", "결제방법", "RS", "트래킹 광고 매체", "트래킹 유입 구분", "결제ID", "환불일", "결제완료일시",
  ];
  const times = ["00:00:00", "14:03:01", "23:59:59"];
  const sheet = [
    headers,
    ...times.map((time, index) => [
      "강의 - 기본", "수강생", "", "", 1000, 0, 1000, "결제완료", "카드", "", "", "", `p${index}`, null,
      { value: new Date(`2026-11-29T${time}Z`), format: "yyyy-mm-dd hh:mm:ss" },
    ]),
  ];
  const bytes = await writeXlsxFile(sheet).toBuffer();
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], "orders.xlsx"));

  const { rows } = await readCourseOrderUpload(form);
  const completedById = new Map(rows.map(row => [row.paymentId, row.paymentCompletedAt]));
  assert.deepEqual(times.map((_, index) => completedById.get(`p${index}`)), [
    "2026-11-29T00:00:00", "2026-11-29T14:03:01", "2026-11-29T23:59:59",
  ]);
});
