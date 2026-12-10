import assert from "node:assert/strict";
import test from "node:test";
import { createCourseRosterShareSignature, verifyCourseRosterShareSignature } from "@/lib/course-orders/public-share";
import type { Applicant } from "./model";
import { fieldMcnRows } from "./field-mcn";

const applicant: Applicant = {
  title: "강의", username: "김가나다", phone: "01012345678", email: "abcdef@example.test",
  inflowPath: "현장속으로_자체MCN", mediaChannel: "채널 A", isNewUser: false,
  appliedAt: null, createdAt: null, firstInflowFreeCourseTitle: null,
};

test("현장속으로 전용 명단은 유입경로가 일치하는 행과 허용된 열만 공개한다", () => {
  const rows = [applicant, { ...applicant, inflowPath: "현장속으로_자체MCN2", username: "다른신청자" }];
  assert.deepEqual(fieldMcnRows(rows, true), [{
    name: "김**다", phone: "010-****-5678", email: "ab****@example.test", channel: "채널 A", membership: "기존회원", appliedAt: "—",
  }]);
  assert.equal(fieldMcnRows(rows, false).length, 1);
  assert.equal(fieldMcnRows(rows, false)[0].email, applicant.email);
  assert.equal(fieldMcnRows([{ ...applicant, phone: "+82-2-1234-5678" }], true)[0].phone, "02-****-5678");
  assert.equal(fieldMcnRows([{ ...applicant, username: "김민", email: "이름@example.test", isNewUser: true }], true)[0].email, "**@example.test");
  assert.equal(fieldMcnRows([{ ...applicant, email: "invalid", isNewUser: null }], true)[0].email, "****");
  assert.deepEqual([true, "false", null].map(isNewUser => fieldMcnRows([{ ...applicant, isNewUser }], false)[0].membership), ["신규회원", "기존회원", "미확인"]);
});

test("유료 명단과 현장속으로 링크는 강의 및 공개 범위를 바꿔 사용할 수 없다", () => {
  const course = "11111111-1111-4111-8111-111111111111";
  const secret = "field-mcn-unit-test-secret-at-least-32-chars";
  const signed = createCourseRosterShareSignature(course, secret, "field-mcn");
  assert.equal(verifyCourseRosterShareSignature(course, signed, secret, "field-mcn"), true);
  assert.equal(verifyCourseRosterShareSignature(course, signed, secret), false);
  assert.equal(verifyCourseRosterShareSignature(course, createCourseRosterShareSignature(course, secret), secret, "field-mcn"), false);
  assert.equal(verifyCourseRosterShareSignature(course.replace(/^1/, "2"), signed, secret, "field-mcn"), false);
});
