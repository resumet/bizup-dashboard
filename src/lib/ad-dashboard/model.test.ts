import assert from "node:assert/strict";
import test from "node:test";
import { campaignKey, report, unit, type Ad, type Snapshot } from "./model";

test("필터를 직전 기간과 일별 합계에 적용하고 캠페인·소재를 DB 순으로 정렬한다", () => {
  const ad: Ad = {
    platform: "meta",
    campaign: "A",
    name: "a",
    webinar: "",
    image: "",
    url: "",
  };
  const ads: Ad[] = [
    ad,
    { ...ad, name: "b" },
    { ...ad, campaign: "B" },
    { ...ad, platform: "google" },
  ];
  const days = [
    [0, "2026-12-09", 50, 1],
    [0, "2026-12-10", 100, 0],
    [1, "2026-12-10", 500, 5],
    [2, "2026-12-10", 400, 8],
    [3, "2026-12-10", 20, 1],
  ] as const;
  const data: Snapshot = {
    ads,
    days: days.map(([ad, date, cost, db]) => ({
      ad,
      date,
      cost,
      db,
      sheet: "강의",
      clicks: 10,
      impressions: 20,
    })),
    statuses: { [campaignKey(ad)]: "active", [campaignKey(ads[2])]: "active" },
    courses: [],
    latest: {},
    outcomes: {},
  };
  const view = report(data, "2026-12-10", "2026-12-16", "강의", "", "active");
  assert.deepEqual(
    view.campaigns.map((c) => c.name),
    ["B", "A"],
  );
  assert.deepEqual(
    view.campaigns[1].ads.map(([id]) => id),
    [1, 0],
  );
  assert.equal(view.total.db, 13);
  assert.equal(view.prior.db, 1);
  assert.equal(view.daily.get("meta2026-12-10")?.cost, 1000);
  assert.equal(unit(view.total.cost, view.total.db), 1000 / 13);
  assert.equal(unit(100, 0), null);
  assert.equal(
    report(data, "2026-12-10", "2026-12-16", "", "google", "unknown").total.db,
    1,
  );
});
