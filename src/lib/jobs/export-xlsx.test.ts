import assert from "node:assert/strict";
import test from "node:test";
import readXlsxFile from "read-excel-file/node";

import { attachmentDisposition, paidRosterXlsxFilename } from "../download-filenames";
import { buildRosterXlsx } from "./export-xlsx";
import type { RosterRow } from "./types";

test("유료수강생 엑셀은 결제방법·RS·결제ID·결제금액을 보존한다", async () => {
  const rows: RosterRow[] = [{id:"paid",sourceRowNumber:2,normalizedPhone:"01011112222",isDuplicate:false,groupChatJoined:false,isExtraParticipant:false,isManuallyAdded:false,memo:"메모",values:{courseName:"강의",optionName:"기본반",customerName:"학생",email:"test@example.test",phone:"01011112222",referrer:"",source:"RS 값",adMedia:"",rs:"RS 값",paymentMethod:"카드",paymentId:"pay-123",paymentAmount:"120000.50"}}];
  const [sheet] = await readXlsxFile(await buildRosterXlsx(rows,"",true));
  assert.deepEqual(sheet.data[0].slice(5),["결제방법","RS","결제ID","결제금액","비고"]);
  assert.deepEqual(sheet.data[1].slice(5),["카드","RS 값","pay-123",120000.5,"메모"]);
});

test("필터 결과를 한글 헤더가 포함된 XLSX 파일로 생성한다", async () => {
  const rows = [{ id: "1", sourceRowNumber: 2, normalizedPhone: "01011112222", isDuplicate: false, groupChatJoined: false, isExtraParticipant: false, isManuallyAdded: false, memo: "재결제 확인", values: { courseName: "AI 실전", optionName: "A", customerName: "홍길동", email: "hong@example.com", phone: "01011112222", referrer: "", source: "검색", adMedia: "네이버" } }] satisfies RosterRow[];
  const buffer = await buildRosterXlsx(rows);
  assert.equal(buffer.subarray(0, 2).toString(), "PK");
  assert.ok(buffer.length > 1_000);
  const [sheet] = await readXlsxFile(buffer);
  const matrix = sheet.data;
  assert.deepEqual(matrix[0], [
    "강의명",
    "옵션명",
    "고객명",
    "이메일",
    "연락처",
    "추천인",
    "유입 경로",
    "광고 매체",
    "비고",
  ]);
  assert.equal(matrix[1][4], "010-1111-2222");
});

test("유료수강생 명단 파일명은 강사·강의·기수와 한국 다운로드 날짜를 사용한다", () => {
  const now = new Date("2026-12-08T15:02:00Z");
  for (const cohort of ["2", "2기"]) {
    const filename = paidRosterXlsxFilename({ instructor_name: "김강사", name: "실전/A (특강)", cohort }, now);
    assert.equal(filename, "김강사-실전_A (특강)-2기-2026-12-09-유료수강생명단.xlsx");
    const header = attachmentDisposition(filename);
    assert.ok(header.includes("%28"));
    assert.equal(decodeURIComponent(header.split("UTF-8''")[1]), filename);
  }
  assert.equal(paidRosterXlsxFilename({}, now), "강사명미입력-강의명미입력-기수 미정-2026-12-09-유료수강생명단.xlsx");
});
