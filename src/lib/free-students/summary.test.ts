import assert from "node:assert/strict";
import test from "node:test";
import type { Applicant } from "./model";
import { courseApplicantCounts, summarizeApplicants } from "./summary";
import { combineApplicants, type LandingApplication } from "./landing-roster";

test("무료 명단은 유입경로와 채널 쌍을 분리하고 미기재도 집계한다", () => {
  const rows = ["릴스트리", "릴스트리", "유튜브", null].map(m => applicant("오가닉", m, null));
  rows.push(applicant("제휴", "유튜브", null));
  assert.deepEqual(Object.fromEntries(summarizeApplicants(rows, null, "pair").paths), {
    "오가닉 · 릴스트리": 2, "오가닉 · 유튜브": 1, "오가닉 · 미기재": 1, "제휴 · 유튜브": 1,
  });
});

test("국제번호가 같은 신청자는 전체에서 한 명으로 세고 .net 필터는 독립적으로 UTM을 보존한다", () => {
  const base = { ...applicant("오가닉", "릴스트리", "2026-12-01"), phone: "010-1234-5678" };
  const entry: LandingApplication = { applicant_name: "테스트", phone: "+82 10-1234-5678", applied_at: "2026-12-02",
    variant: "domestic", source: "kakao", medium: "paid", campaign: "ownpaid", placement: "f8eeLc" };
  const { all, net, tags } = combineApplicants([base], [entry, {...entry, phone: "01012345678"},
    {...entry, phone:"01011112222", variant:"google", source:"google", placement:"google"}], "강의");
  assert.equal(all.length, 2);
  assert.equal(net.length, 2);
  assert.equal(all[0].mediaChannel, "릴스트리");
  assert.equal(net[0].mediaChannel, "네이버");
  assert.equal(net[0].phone, "010-1234-5678");
  assert.equal(net[1].mediaChannel, "구글");
  assert.match(tags.get(all[0])!, /channel=ownpaid · media=f8eeLc/);
  assert.equal(courseApplicantCounts(all).paid.구글, 1);
  assert.equal(combineApplicants([], [entry], "강의").all.length, 1);
  const first = combineApplicants([base], [{...entry, applied_at:"2026-11-29"}], "강의").all[0];
  assert.equal(first.inflowPath, "국내매체");
  assert.equal(first.mediaChannel, "네이버");
  assert.equal(base.inflowPath, "오가닉");
});

function applicant(inflowPath: string | null, mediaChannel: string | null, appliedAt: string | null): Applicant {
  return { title: null, username: "수강생", email: null, phone: null, appliedAt, inflowPath, mediaChannel,
    isNewUser: null, createdAt: "2026-01-01T00:00:00Z", firstInflowFreeCourseTitle: null };
}

test("강의 카드에는 광고 매체별 인원과 전체 오가닉 인원, 상위 두 채널만 표시한다", () => {
  const rows = [
    ["그로스임팩트", "메타"], ["퍼널", " Google "], ["Meta", ""], ["오가닉", "릴스"],
    ["자체광고", "구글"], ["자체광고", "메타광고"], ["유입정보 없음", ""],
    ["오가닉", "릴스"], ["채널 A", "유튜브"], ["채널 A", "유튜브"], ["채널 A", "유튜브"],
    ["오가닉", "블로그"], ["오가닉", ""], ["", ""], ["제휴", "기타"],
  ].map(([inflowPath, mediaChannel]) => ({ inflowPath, mediaChannel }));
  assert.deepEqual(courseApplicantCounts(rows), {
    paid: { 메타: 3, 구글: 2 }, organic: 7, topChannels: [["채널 A", 3], ["릴스", 2]],
  });
  assert.deepEqual(courseApplicantCounts([]), { paid: { 메타: 0, 구글: 0 }, organic: 0, topChannels: [] });
});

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
