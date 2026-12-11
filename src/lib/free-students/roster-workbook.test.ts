import assert from "node:assert/strict";
import test from "node:test";
import readXlsxFile from "read-excel-file/node";
import type { Applicant } from "./model";
import { buildFreeStudentRosterWorkbook, freeStudentRosterEntries } from "./roster-workbook";

const applicant: Applicant = {
  title: "원본 랜딩 강의", username: "홍길동", email: "hong@example.test", phone: "+82 10 1234 5678",
  appliedAt: "2026-12-01T02:03:04.567Z", inflowPath: "콘텐츠", mediaChannel: "블로그",
  isNewUser: false, createdAt: "2024-01-02T00:00:00Z", firstInflowFreeCourseTitle: "첫 수업",
};
const courses = [
  { name: "광고중개사", cohort: "1", rows: [
    applicant, { ...applicant, phone: "010-1234-5678" }, { ...applicant, phone: null },
  ] },
  { name: "광고중개사", cohort: "2", rows: [
    { ...applicant, username: "다른 이름", phone: "1012345678" },
    { ...applicant, username: "=1+1", phone: "02-123-4567", isNewUser: true },
    { ...applicant, phone: "+82 2 123 4567" },
    { ...applicant, username: "연락처 없음", phone: null },
  ] },
];

test("단순명단은 강의 안과 강의 간에 중복된 휴대폰·유선번호의 첫 신청만 남기고 빈 번호는 개별 행으로 보존한다", async () => {
  const { buffer, count } = await buildFreeStudentRosterWorkbook(courses, "simple");
  const [sheet] = await readXlsxFile(buffer);
  assert.equal(count, 4);
  assert.equal(sheet.sheet, "단순명단");
  assert.deepEqual(sheet.data, [
    ["이름", "전화번호"], ["홍길동", "010-1234-5678"], ["홍길동", null],
    ["=1+1", "02-123-4567"], ["연락처 없음", null],
  ]);
});

test("원본명단은 중복 번호의 첫 신청에서 출처, 원래 시각과 정밀도, 불리언과 연락처 원문까지 보존한다", async () => {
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
    ["1", applicant.phone, false], ["1", null, false], ["2", "02-123-4567", true], ["2", null, false],
  ]);
});

test("같은 이름과 이메일이라도 전화번호가 다르거나 식별할 수 없으면 합치지 않는다", async () => {
  const numbers = ["０１０９８７６５４３２", "010-9876-5432", "01098765433", "010-****-5432", "010-****-5432"];
  for (const format of ["simple", "original"] as const) {
    const { buffer, count } = await buildFreeStudentRosterWorkbook([
      { name: "테스트 강의", cohort: null, rows: numbers.map(phone => ({ ...applicant, phone })) },
    ], format);
    const [sheet] = await readXlsxFile(buffer);
    assert.equal(count, 4);
    assert.deepEqual(sheet.data.slice(1).map(row => row[format === "simple" ? 1 : 5]), [
      ...(format === "simple" ? ["010-9876-5432", "010-9876-5433"] : [numbers[0], numbers[2]]),
      numbers[3], numbers[4],
    ]);
  }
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

const callSalesPhones = [
  "010-3951-2153", "010-7775-1359", "010-2452-1359",
  "010-5694-2153", "010-5806-1359", "010-8197-2153",
];

test("콜세일즈 추가 시 두 엑셀 형식 모두 여섯 구간에 한 명씩 넣고 기존 행 순서를 유지한다", async () => {
  const rows = Array.from({ length: 53 }, (_, i) => ({ ...applicant, phone: null, username: `신청자${i}` }));
  const selected = [{ name: "강의", cohort: "1", rows }];
  const options = { includeCallSalesContacts: true };
  for (const format of ["simple", "original"] as const) {
    const { buffer, count } = await buildFreeStudentRosterWorkbook(selected, format, options);
    assert.equal(count, freeStudentRosterEntries(selected, options).length);
    const [sheet] = await readXlsxFile(buffer);
    const data = sheet.data.slice(1);
    const nameIndex = format === "simple" ? 0 : 3;
    const phoneIndex = format === "simple" ? 1 : 5;
    assert.deepEqual(data.filter(row => !row[phoneIndex]).map(row => row[nameIndex]), rows.map(row => row.username));
    const phones = new Set();
    for (let i = 0; i < 6; i++) {
      const group = data.slice(Math.floor(i * count / 6), Math.floor((i + 1) * count / 6));
      const contacts = group.filter(row => callSalesPhones.includes(String(row[phoneIndex])));
      assert.equal(contacts.length, 1);
      assert.match(String(contacts[0][nameIndex]), /^[가-힣]{3}$/u);
      assert.equal(contacts[0].filter(Boolean).length, 2);
      phones.add(contacts[0][phoneIndex]);
    }
    assert.equal(phones.size, 6);
  }
});

test("지정 번호가 기존 신청자나 제외한 결제자와 겹치면 추가하지 않는다", () => {
  const selected = [{ name: "강의", cohort: null, rows: [{ ...applicant, phone: "+82 10 3951 2153" }] }];
  const entries = freeStudentRosterEntries(selected, {
    includeCallSalesContacts: true, excludedPhones: new Set(["01077751359"]),
  });
  assert.equal(entries.length, 5);
  assert.equal(entries.filter(({ row }) => row.username === applicant.username).length, 1);
  assert.ok(entries.every(({ row }) => row.phone !== callSalesPhones[0] && row.phone !== callSalesPhones[1]));
});
