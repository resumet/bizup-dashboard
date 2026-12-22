import assert from "node:assert/strict";
import test from "node:test";
import readXlsxFile from "read-excel-file/node";
import { allSurveyResponses, answerHeaders, type SurveyResponse } from "./chat-answers";
import { surveyWorkbook } from "./chat-answers-xlsx";

const sample: SurveyResponse = {
  submission_id: "1", submitted_at: "2026-12-21T16:10:00Z",
  answers: { name: "", ages: ["20대", "30대"], job: "회사원", sideJob: "없음", question: "=1+1\n두 번째 줄", consent: true },
};

test("전체 답안지를 여러 번 조회하고 표와 동일한 열 순서로 엑셀에 저장한다", async () => {
  const records = Array.from({ length: 1001 }, (_, i) => ({ ...sample, submission_id: String(i) }));
  const rows = await allSurveyResponses(async (start, limit) => ({ data: records.slice(start, start + limit), count: records.length }));
  assert.deepEqual(rows, records);
  const [sheet] = await readXlsxFile(await surveyWorkbook(rows));
  assert.equal(sheet.data.length, 1002);
  assert.deepEqual(sheet.data[0], answerHeaders);
  assert.deepEqual(sheet.data[1001], ["2026-12-22 01:10", "익명", "회사원", "20대, 30대", "없음", "=1+1\n두 번째 줄", "동의"]);
});

test("조회 도중 응답이 누락되면 불완전한 파일을 내보내지 않는다", async () => {
  await assert.rejects(allSurveyResponses(async () => ({ data: [], count: 2 })), /변경/);
  assert.deepEqual(await allSurveyResponses(async () => ({ data: [], count: 0 })), []);
});
