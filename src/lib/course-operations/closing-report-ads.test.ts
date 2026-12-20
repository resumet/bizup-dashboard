import assert from "node:assert/strict";
import test from "node:test";
import { closingOutcomes, summarizeClosingAds, type ClosingAdRow } from "./closing-report-ads";

const first: ClosingAdRow = {
  metric_date: "2026-12-01", google_spend: 10_000, google_impressions: 1_000, google_ad_leads: 5,
  meta_spend: 60_000, meta_impressions: 6_000, meta_ad_leads: 10, chat_room_members: 120,
};

test("매체별 단가와 전체 단가는 기간 총비용과 총건수로 계산한다", () => {
  const result = summarizeClosingAds([first, {
    ...first, metric_date: "2026-12-02", google_spend: 30_000, google_impressions: 3_000, google_ad_leads: 15,
    meta_spend: 0, meta_impressions: 0, meta_ad_leads: 0, chat_room_members: null,
  }]);
  assert.deepEqual(result.channels, [
    { label: "구글", spend: 40_000, cpl: 2_000, cpm: 10_000 },
    { label: "메타", spend: 60_000, cpl: 6_000, cpm: 10_000 },
    { label: "합계", spend: 100_000, cpl: 100_000 / 30, cpm: 10_000 },
  ]);
  assert.equal(result.chat, 120);
});

test("누적 톡방은 최근 기록을 사용하고 저장된 웨비나 인원은 0도 유지한다", () => {
  const rows = [first, { ...first, metric_date: "2026-12-02", chat_room_members: 100 }];
  assert.equal(summarizeClosingAds(rows).chat, 100);
  const result = summarizeClosingAds(rows, {
    group_chat_count: 0, live_start_count: 0, live_peak_count: null, live_end_count: 20,
  }, { live_start_count: 10, live_peak_count: 80, live_end_count: 12 });
  assert.deepEqual([result.chat, result.start, result.peak, result.end], [0, 0, 80, 20]);
});

test("광고 기록이 없어도 실측 인원을 표시하고 미집계와 0을 구분한다", () => {
  const empty = summarizeClosingAds([], null, { live_start_count: 42 });
  assert.deepEqual([empty.start, empty.peak, empty.end, empty.chat], [42, null, null, null]);
  assert(empty.channels.every(row => row.spend === null && row.cpl === null && row.cpm === null));
  const result = summarizeClosingAds([{ ...first, google_spend: 0, google_ad_leads: 0, google_impressions: 0 }]);
  assert.deepEqual(result.channels[0], { label: "구글", spend: 0, cpl: null, cpm: null });
});

test("위험 기준은 반올림 전 DB 30% 미만, 톡방 최대 25% 미만이며 종료도 최대 인원을 기준으로 한다", () => {
  const ads = summarizeClosingAds([{ ...first, chat_room_members: 1_879 }], {
    group_chat_count: 1_800, live_start_count: 121, live_peak_count: 478, live_end_count: 151,
  });
  const result = closingOutcomes(ads, 2_124, 42, 116_560_000);
  assert.equal(result.lowDb, true);
  assert.equal(result.lowChat, false);
  assert.equal(result.liveToChat?.toFixed(1), "25.4");
  assert.equal(result.endToChat?.toFixed(1), "8.0");
  const exact = closingOutcomes({ ...ads, peak: 30, peakChat: 120 }, 100, 0, 0);
  assert.equal(exact.lowDb || exact.lowChat, false);
  const both = closingOutcomes({ ...ads, peak: 29, peakChat: 120 }, 100, 0, 0);
  assert.equal(both.lowDb && both.lowChat, true);
  const missing = closingOutcomes({ ...ads, peakChat: 0 }, null, 0, 0);
  assert.equal(missing.lowDb || missing.lowChat, false);
});
