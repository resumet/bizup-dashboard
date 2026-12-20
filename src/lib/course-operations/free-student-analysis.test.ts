import assert from "node:assert/strict";
import test from "node:test";
import { createFreeStudentAnalysis } from "./free-student-analysis";

const row = { username: "김학생", phone: "010-1234-5678", email: "A@example.com", appliedAt: "2026-02-01 10:00" };

test("같은 강의 중복 신청을 제외하고 이메일만 있던 신청도 이후 확인된 전화번호와 연결한다", () => {
  const analysis = createFreeStudentAnalysis();
  analysis.addApplications("first", [{ ...row, phone: null, email: " a@example.com " }]);
  analysis.addApplications("second", [row, { ...row, phone: "+82 10-1234-5678", username: "새 이름", appliedAt: "2026-02-01T01:15:00Z" }]);
  analysis.addApplications("third", [{ ...row, phone: "1012345678", email: null }]);
  analysis.addApplications("empty", []);
  assert.deepEqual(analysis.result(), {
    courseCount: 3, studentCount: 1, repeatCount: 1, excluded: 0,
    ranking: [{ name: "새 이름", phone: "01012345678", email: "a@example.com", courses: ["first", "second", "third"],
      appliedAt: Date.parse("2026-02-01T01:15:00Z") }],
  });
});

test("동명이인과 공유 이메일은 분리하고 식별 불가능한 신청은 제외한다", () => {
  const analysis = createFreeStudentAnalysis();
  analysis.addApplications("a", [row, { ...row, phone: null }, { ...row, phone: "-", email: "" }]);
  analysis.addApplications("b", [{ ...row, phone: "010-2222-3333" }]);
  analysis.addApplications("c", [{ ...row, phone: null, email: "solo@example.org" }]);
  analysis.addApplications("d", [{ ...row, phone: null, email: "SOLO@example.org" }]);
  const result = analysis.result();
  assert.equal(result.excluded, 2);
  assert.equal(result.studentCount, 3);
  assert.deepEqual(result.ranking.map(student => student.courses), [["c", "d"], ["a"], ["b"]]);
});

test("신청 강의 수 우선, 동률이면 최근 신청과 이름순으로 정확히 50명만 반환한다", () => {
  const analysis = createFreeStudentAnalysis();
  analysis.addApplications("a", Array.from({ length: 53 }, (_, i) => ({
    ...row, phone: String(1000000000 + i), email: null, appliedAt: new Date(1000 * i).toISOString(),
  })));
  analysis.addApplications("b", [{ ...row, phone: "01000000000", appliedAt: "bad" }]);
  const { ranking, studentCount } = analysis.result();
  assert.equal(studentCount, 53);
  assert.equal(ranking.length, 50);
  assert.equal(ranking[0].courses.length, 2);
  assert.equal(ranking[1].appliedAt, 52000);
  assert.equal(ranking.at(-1)?.appliedAt, 4000);

  const tied = createFreeStudentAnalysis();
  tied.addApplications("a", [row, { ...row, username: "강학생", phone: "01012340000" }]);
  assert.deepEqual(tied.result().ranking.map(student => student.name), ["강학생", "김학생"]);
});

test("신청 내역이 없으면 순위와 집계가 비어 있다", () => {
  assert.deepEqual(createFreeStudentAnalysis().result(), {
    ranking: [], courseCount: 0, studentCount: 0, repeatCount: 0, excluded: 0,
  });
});
