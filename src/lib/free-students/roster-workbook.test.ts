import assert from "node:assert/strict";
import test from "node:test";
import readXlsxFile from "read-excel-file/node";
import type { Applicant } from "./model";
import { buildFreeStudentRosterWorkbook } from "./roster-workbook";

const applicant: Applicant = {
  title: "원본 랜딩 강의", username: "홍길동", email: "hong@example.test", phone: "+82 10 1234 5678",
  appliedAt: "2026-12-01T02:03:04.567Z", inflowPath: "콘텐츠", mediaChannel: "블로그",
  isNewUser: false, createdAt: "2024-01-02T00:00:00Z", firstInflowFreeCourseTitle: "첫 수업",
};
const courses = [
  { name: "광고중개사", cohort: "1", rows: [applicant, { ...applicant, phone: null }] },
  { name: "광고중개사", cohort: "2", rows: [
    { ...applicant, phone: "1012345678" },
    { ...applicant, username: "=1+1", phone: "02-123-4567", isNewUser: true },
  ] },
];

test("단순명단은 선택 강의의 신청 순서를 지키고 중복·빈 번호·유선번호를 포함해 이름과 전화번호만 담는다", async () => {
  const { buffer, count } = await buildFreeStudentRosterWorkbook(courses, "simple");
  const [sheet] = await readXlsxFile(buffer);
  assert.equal(count, 4);
  assert.equal(sheet.sheet, "단순명단");
  assert.deepEqual(sheet.data, [
    ["이름", "전화번호"], ["홍길동", "010-1234-5678"], ["홍길동", null],
    ["홍길동", "010-1234-5678"], ["=1+1", "02-123-4567"],
  ]);
});

test("원본명단은 강의와 기수별 출처, 원래 시각과 정밀도, 불리언과 연락처 원문을 포함한 전체 필드를 보존한다", async () => {
  const { buffer, count } = await buildFreeStudentRosterWorkbook(courses, "original");
  const [sheet] = await readXlsxFile(buffer);
  assert.equal(count, 4);
  assert.equal(sheet.sheet, "원본명단");
  assert.deepEqual(sheet.data[0], [
    "선택 강의명", "기수", "강의명", "이름", "이메일", "전화번호", "신청일시(원본)",
    "유입경로", "매체/채널", "신규회원", "가입일시(원본)", "최초 유입 무료강의",
  ]);
  assert.deepEqual(sheet.data[1], [
    "광고중개사", "1", applicant.title, applicant.username, applicant.email, applicant.phone, applicant.appliedAt,
    applicant.inflowPath, applicant.mediaChannel, false, applicant.createdAt, applicant.firstInflowFreeCourseTitle,
  ]);
  assert.deepEqual(sheet.data.slice(1).map(row => [row[1], row[5], row[9]]), [
    ["1", applicant.phone, false], ["1", null, false], ["2", "1012345678", false], ["2", "02-123-4567", true],
  ]);
});

test("제외 후 남은 신청자가 없어도 올바른 열 제목과 0건을 반환한다", async () => {
  for (const format of ["simple", "original"] as const) {
    const { buffer, count } = await buildFreeStudentRosterWorkbook([{ name: "빈 강의", cohort: null, rows: [] }], format);
    const [sheet] = await readXlsxFile(buffer);
    assert.equal(count, 0);
    assert.equal(sheet.data.length, 1);
    assert.equal(sheet.data[0].length, format === "simple" ? 2 : 12);
  }
});
