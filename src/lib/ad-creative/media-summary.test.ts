import assert from "node:assert/strict";
import test from "node:test";
import { summarizeCourseMedia, summarizeCreativeMedia } from "./media-summary";
import { courseCreativePeriod, filterCreativeRowsByNickname, type CreativeRow } from "./model";

const row: CreativeRow = {
  platform: "meta", date: "2026-11-17", ad: "소재A", webinar: "김선아웨비나", instructor: "",
  campaign: "", group: "", status: "", adType: "", cost: 100, impressions: 40, clicks: 2, conversions: 0.5,
};

test("소재 수는 매체 안에서 중복을 제거하고 합계 단가와 비율은 전체 분모로 계산한다", () => {
  const [meta, google, total] = summarizeCreativeMedia([
    row, { ...row, date: "2026-11-18" },
    { ...row, platform: "google", cost: 800, impressions: 120, clicks: 6, conversions: 3 },
  ]);
  assert.equal(meta.creatives, 1);
  assert.equal(google.creatives, 1);
  assert.deepEqual(total, { label: "합계", creatives: 2, cost: 1000, impressions: 200, clicks: 10,
    leads: 4, cpl: 250, cpm: 5000, ctr: 0.05, cpc: 100, conversionRate: 0.4 });
});

test("빈 매체와 분모가 0인 지표는 원본 시트처럼 0을 표시한다", () => {
  const [meta, google] = summarizeCreativeMedia([{ ...row, impressions: null, clicks: 0, conversions: null }]);
  assert.equal(google.creatives, 0);
  for (const item of [meta, google]) assert.deepEqual([item.cpl, item.cpm, item.ctr, item.cpc, item.conversionRate], [0, 0, 0, 0, 0]);
});

test("목록은 강사 닉네임에 맞는 두 매체의 합계 지표만 반환한다", () => {
  const rows: CreativeRow[] = [
    row,
    { ...row, platform: "google", webinar: "김선아 웨비나", cost: 900, impressions: 160, clicks: 8, conversions: 3.5 },
    { ...row, webinar: "다른강사웨비나", cost: 6000 },
  ];
  const period = { startDate: row.date, endDate: row.date };
  assert.deepEqual(summarizeCourseMedia(rows, "김선아", period), {
    label: "합계", creatives: 2, cost: 1000, impressions: 200, clicks: 10, leads: 4,
    cpl: 250, cpm: 5000, ctr: 0.05, cpc: 100, conversionRate: 0.4,
  });
  assert.equal(summarizeCourseMedia(rows, "미등록", period), null);
  assert.equal(summarizeCourseMedia(rows, "", period), null);
});

test("같은 강사의 이전·다음 기수를 제외하고 시작일과 한국 시간 웨비나 당일을 모두 집계한다", () => {
  const start = "2026-11-24", webinar = "2026-12-13T15:30:00Z", now = new Date("2026-12-16T15:10:00Z");
  const rows = ["2026-06-10", start, "2026-12-14", "2026-12-15", "2026-12-17"].map(date => ({ ...row, date }));
  const period = courseCreativePeriod(start, null, webinar, now);
  assert.deepEqual(filterCreativeRowsByNickname(rows, "김선아", period), rows.slice(1, 3));
  assert.equal(summarizeCourseMedia(rows, "김선아", period)?.cost, 200);
  assert.equal(courseCreativePeriod(start, "2026-12-15", webinar, now).endDate, "2026-12-15");
  assert.equal(courseCreativePeriod(start, null, null, now).endDate, "2026-12-16");
  assert.equal(courseCreativePeriod(start, "2026-12-20", webinar, now).endDate, "2026-12-16");
});
