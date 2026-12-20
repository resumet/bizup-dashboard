import assert from "node:assert/strict";
import test from "node:test";
import { attendanceCells, attendanceSections, attendanceShare } from "./model";
import { buildAttendanceReport, type CheckIn } from "./report";

const entry = (n: number): CheckIn => ({ name: "수강생" + n, phone: "0101234000" + n,
  email: n + "@example.org", kakao_id: String(n), course_name: "강의", attended_at: "2026-12-20T15:01:00Z" });
const free = (n: number) => ({ ...entry(n), username: entry(n).name });
const paid = (n: number) => ({ name: entry(n).name, phones: [entry(n).phone], emails: [], day: "", revenue: 100 });

test("A–J는 무료 신청, 출석, 실결제 여부를 빠짐없이 분류하고 그룹별 분모를 사용한다", () => {
  const report = buildAttendanceReport("강의", [1,2,3,4,5,7,7].map(free),
    [...[0,2,4,6].map(paid), { ...paid(7), revenue: 0 }], [0,1,2,3].map(entry), [0,1,4,5].map(entry));
  const sections = attendanceSections(report);
  assert.equal(report.people.length, 8);
  assert.equal(sections.length, 16);
  const expected = { first: "0123", second: "0145", A: "7", B: "23", C: "45", D: "0", E: "24", F: "1357",
    G1: "0", G2: "1", H1: "2", H2: "3", I1: "4", I2: "5", J1: "6", J2: "7" };
  for (const { key, rows, total } of sections) {
    assert.equal(rows.map(p => p.name.slice(-1)).sort().join(""), expected[key as keyof typeof expected], key);
    assert.equal(total, key.length > 2 ? 8 : key === "D" || key.length === 2 ? 2 : 6);
  }
  assert.equal(attendanceCells(report.first[0])[4], "2026-12-21 00:01:00");
  assert.equal(attendanceShare(1, 3), "33.3%");
  assert.equal(attendanceShare(0, 0), "—");
  assert.ok(!JSON.stringify(report).includes("kakao_id"));
});

test("계정의 번호 변경, 국가번호, 이메일 단독 대조, 식별 불가 행을 처리한다", () => {
  const report = buildAttendanceReport("강의", [{ ...free(1), phone: "+82 10-1234-0001" },
    { ...free(1), phone: "", email: "1@EXAMPLE.ORG" }, { username: "제외", phone: "", email: "" }],
    [paid(2)], [entry(1)], [{ ...entry(2), kakao_id: "1" }]);
  assert.equal(report.people.length, 1);
  assert.equal(report.excluded, 1);
  assert.equal(report.people[0].paid && report.people[0].applied, true);
  assert.equal(report.second[0].phone, "010-1234-0002");
  assert.equal(attendanceSections(report).find(s => s.key === "G1")?.rows.length, 1);
});
