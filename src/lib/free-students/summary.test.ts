import assert from "node:assert/strict";
import test from "node:test";
import type { Applicant } from "./model";
import { summarizeApplicants } from "./summary";

function applicant(inflowPath: string | null, mediaChannel: string | null, appliedAt: string | null): Applicant {
  return { title: null, username: "수강생", email: null, phone: null, appliedAt, inflowPath, mediaChannel,
    isNewUser: null, createdAt: "2026-01-01T00:00:00Z", firstInflowFreeCourseTitle: null };
}

test("전체 명단을 유입경로별로 집계하고 한국 신청일 자정과 연도를 구분한다", () => {
  const rows = [
    applicant(" 광고 ", "구글", "2026-12-31T14:59:59Z"),
    applicant("광고", " 네이버 ", "2026-12-31T15:00:00Z"),
    applicant(null, "네이버", "2027-01-01 23:30:00"),
    applicant("오가닉", " ", "날짜 미상"),
    applicant(" ", null, null),
  ];
  const result = summarizeApplicants(rows, "2027-01-01");
  assert.deepEqual(Object.fromEntries(result.paths), { 광고: 2, 미기재: 2, 오가닉: 1 });
  assert.deepEqual(result.days, [["2026-12-31", 1], ["2027-01-01", 2]]);
  assert.equal(result.undated, 2);
  assert.equal(result.days.reduce((total, [, count]) => total + count, result.undated), rows.length);
});

test("빈 명단과 한 페이지를 넘는 명단에서도 각 명단 행을 한 번씩 센다", () => {
  assert.deepEqual(summarizeApplicants([], "2026-12-08"), { paths: [], days: [], undated: 0 });
  const rows = Array.from({ length: 1234 }, () => applicant("광고", "구글", "2026-12-08"));
  assert.deepEqual(summarizeApplicants(rows, null), {
    paths: [["광고", 1234]], days: [["2026-12-08", 1234]], undated: 0,
  });
});

test("그로스임팩트만 매체별로 나누고 신청이 없는 라이브일도 표시한다", () => {
  const rows = ["메타", " Meta ", "구글", null].map(medium => applicant("그로스임팩트", medium, "2026-11-28"));
  rows.push(applicant("제휴", "메타", "2026-11-30"));
  const result = summarizeApplicants(rows, "2026-11-29");
  assert.deepEqual(Object.fromEntries(result.paths), {
    "그로스임팩트 (메타)": 2, "그로스임팩트 (구글)": 1, "그로스임팩트 (매체 미확인)": 1, 제휴: 1,
  });
  assert.deepEqual(result.days, [["2026-11-28", 4], ["2026-11-29", 0], ["2026-11-30", 1]]);
});
