import assert from "node:assert/strict";
import test from "node:test";
import { matchAppliedChannels, recentMaxima, shareFields, type ChannelRecord } from "./channel-share";

const record: ChannelRecord = {
  channel_id: "UCabcdefghijklmnopqrstuv", alias: "예시",
  channel: { name: "예시 채널", url: "https://www.youtube.com/@example", subscribers: null, reported: 123 },
};
test("채널 ID, 핸들, 별명으로 신청한 같은 채널은 하나로 표시한다", () => {
  const matches = matchAppliedChannels([
    { channel_name: "이전 이름", channel_url: `https://www.youtube.com/channel/${record.channel_id}` },
    { channel_name: "예시", channel_url: "" },
    { channel_name: "예시 채널", channel_url: "https://m.youtube.com/@example/videos?si=test" },
  ], [record]);
  assert.deepEqual(matches, [{ record, name: record.channel.name, url: record.channel.url }]);
});
test("동명 채널 또는 다른 채널 ID의 통계를 가져오지 않는다", () => {
  const second = { ...record, channel_id: "UCABCDEFGHIJKLMNOPQRSTUV", channel: { ...record.channel, url: "https://youtube.com/@second" } };
  const [ambiguous] = matchAppliedChannels([{ channel_name: "예시", channel_url: "" }], [record, second]);
  assert.equal(ambiguous.record, undefined);
  const [different] = matchAppliedChannels([{ channel_name: "예시 채널", channel_url: `https://youtube.com/channel/${second.channel_id}` }], [record]);
  assert.equal(different.record, undefined);
});
test("조회와 댓글의 최대값을 독립 계산하고 숨김, 미집계, 0건을 구분한다", () => {
  assert.deepEqual(recentMaxima([{ views: 93, comments: null }, { views: 20, comments: 42 }]), { maxViews: 93, maxComments: 42 });
  assert.deepEqual(recentMaxima([]), { maxViews: null, maxComments: null });
  const fields = Object.fromEntries(shareFields({ name: "채널", url: "", subscribers: null, matched: true, videos: 123, ...recentMaxima([{ views: 0, comments: null }]) }));
  assert.equal(fields["최근 5개 영상 최대 조회수"], "0회");
  assert.equal(fields["최근 5개 영상 최대 댓글 수"], "미집계");
  assert.equal(fields["구독자 수"], "비공개 또는 미제공");
  assert.equal(fields["전체 영상 수"], "123개");
});
