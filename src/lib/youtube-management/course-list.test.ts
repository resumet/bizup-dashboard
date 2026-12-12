import assert from "node:assert/strict";
import test from "node:test";
import { courseAppearanceChannels, confirmedFeeSummary, countYoutubeAppearances, groupYoutubeCourses, orderedChannelChips, YOUTUBE_COURSE_GROUPS } from "./course-list";

test("유튜브 관리 강의를 상태별로 나누고 진행중·준비중을 기본으로 연다", () => {
  assert.deepEqual(YOUTUBE_COURSE_GROUPS, [
    { key: "ongoing", label: "진행중", defaultOpen: true },
    { key: "preparing", label: "준비중", defaultOpen: true },
    { key: "completed", label: "완료", defaultOpen: false },
    { key: "canceled", label: "취소", defaultOpen: false },
    { key: "on_hold", label: "보류", defaultOpen: false },
  ]);
  const courses = [
    { id: "ongoing", status: "ongoing" },
    { id: "legacy-active", status: "active" },
    { id: "planned", status: "planned" },
    { id: "preparing", status: "preparing" },
    { id: "completed", status: "completed" },
    { id: "canceled", status: "canceled" },
    { id: "on-hold", status: "on_hold" },
  ];
  const grouped = groupYoutubeCourses(courses);
  assert.deepEqual(grouped.ongoing.map(({ id }) => id), ["ongoing", "legacy-active", "planned"]);
  assert.deepEqual(grouped.preparing.map(({ id }) => id), ["preparing"]);
  assert.deepEqual(grouped.completed.map(({ id }) => id), ["completed"]);
  assert.deepEqual(grouped.canceled.map(({ id }) => id), ["canceled"]);
  assert.deepEqual(grouped.on_hold.map(({ id }) => id), ["on-hold"]);
});

test("출연 확정은 확정 상태만, 업로드 완료는 업로드 일정이 있는 항목만 집계한다", () => {
  assert.deepEqual(countYoutubeAppearances([
    { request_status: "confirmed", upload_date: "2026-11-01" },
    { request_status: "planned", upload_date: null },
    { request_status: "requested", upload_date: "2026-11-02" },
    { request_status: "declined" },
    { request_status: "confirmed", upload_date: null },
  ]), { appearanceCount: 5, confirmedAppearanceCount: 2, uploadCompletedCount: 2 });
  assert.deepEqual(countYoutubeAppearances([]), { appearanceCount: 0, confirmedAppearanceCount: 0, uploadCompletedCount: 0 });
});
test("출연 불가만 뒤로 보내고 같은 채널에 진행 중인 신청이 있으면 채널색을 유지한다", () => {
  const channels = [
    { name: "가", confirmed: false, declined: true },
    { name: "나", confirmed: false, declined: true },
    { name: "다", confirmed: false, declined: false },
    { name: " 가 ", confirmed: true, declined: false },
    { name: "라", confirmed: false, declined: true },
  ].map(channel => ({ ...channel, href: null, appearanceFee: null, channelKey: channel.name.trim() }));
  assert.deepEqual(orderedChannelChips(channels), [
    { name: "다", declined: false }, { name: "가", declined: false },
    { name: "나", declined: true }, { name: "라", declined: true },
  ].map(channel => ({ ...channel, href: null, appearanceFee: null })));
});

test("별명이 같은 두 채널은 각자의 링크로 표시한다", () => {
  const channels = ["first", "second"].map(handle => ({
    channelKey: handle, appearanceFee: null, name: "별명", href: `https://www.youtube.com/@${handle}`, confirmed: true, declined: false,
  }));
  assert.deepEqual(orderedChannelChips(channels).map(chip => chip.href), channels.map(chip => chip.href));
});

test("채널 단가를 주소·이름·별명으로 찾고 같은 강의의 확정 채널만 한 번씩 집계한다", () => {
  const catalog = [
    { channelId: "UCabc", channelName: "등록 채널", alias: "별칭", channelUrl: "https://www.youtube.com/@one", appearanceFee: 120000 },
    { channelName: "무료", channelUrl: "https://www.youtube.com/@free", appearanceFee: 0 },
  ];
  const channel = (channel_name: string, request_status: string, channel_url = "") =>
    courseAppearanceChannels(catalog, [{ channel_name, channel_url, request_status }])[0];
  const rows = [
    channel("별칭", "confirmed"), channel("예전 이름", "confirmed", "https://youtube.com/channel/UCabc"),
    channel("무료", "confirmed"), channel("단가 없음", "confirmed"),
    channel("예정", "planned"), channel("협의 중", "requested"), channel("거절", "declined"),
  ];
  assert.deepEqual(rows.slice(0, 4).map(row => row.appearanceFee), [120000, 120000, 0, null]);
  assert.deepEqual(confirmedFeeSummary([channel("미등록", "confirmed")]), { total: null, missing: 1 });
  assert.deepEqual(confirmedFeeSummary(rows), { total: 132000, missing: 1 });
  assert.deepEqual(confirmedFeeSummary([channel("별칭", "requested"), channel("무료", "declined")]), { total: 0, missing: 0 });
});

test("같은 강의의 초월·두부 동시 등록은 상태와 순서에 관계없이 두부만 0원이고, 단독 등록은 정상 단가다", () => {
  const catalog = [
    { channelId: "UCS3DMEqxRo-WbPfXYcO7nCA", channelName: "초월스토리 - 돈버는 사장님들", alias: "초월스토리", channelUrl: "https://youtube.com/@primary", appearanceFee: 500005 },
    { channelId: "UCMbM5we2iAcmMak0Ytw4lOg", channelName: "두시간 부업만 일로와", alias: "두부", channelUrl: "https://youtube.com/@secondary", appearanceFee: 300005 },
  ];
  const dubu = { channel_name: "두부", channel_url: "", request_status: "confirmed" };
  const chowol = { channel_name: "예전 이름", channel_url: catalog[0].channelUrl, request_status: "requested" };
  const channels = (rows: typeof dubu[]) => courseAppearanceChannels(catalog, rows);
  assert.deepEqual(channels([dubu, chowol]).map(c => c.appearanceFee), [0, 500005]);
  assert.equal(confirmedFeeSummary(channels([dubu, chowol])).total, 0);
  assert.equal(confirmedFeeSummary(channels([{ ...chowol, request_status: "confirmed" }, dubu, dubu])).total, 550006);
  assert.equal(confirmedFeeSummary(channels([dubu])).total, 330006);
  assert.equal(confirmedFeeSummary(channels([dubu, { ...chowol, channel_name: "초월", channel_url: "", request_status: "confirmed" }])).total, 550006);
  assert.equal(catalog[1].appearanceFee, 300005);
});
