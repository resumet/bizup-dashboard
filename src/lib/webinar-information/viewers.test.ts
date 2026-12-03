import assert from "node:assert/strict";
import test from "node:test";
import { INTERVAL_MS, liveReading, viewerRows, nextViewerSlot, type ViewerSample } from "./viewers";

test("한국시간 19:20에 시작하고 늦은 시작과 자정 이후에도 같은 10분 간격을 유지한다", () => {
  const day = "2026-12-31";
  for (const [after, expected] of [
    ["2026-12-30T10:00", "2026-12-31T19:20"], ["2026-12-31T19:20", "2026-12-31T19:20"],
    ["2026-12-31T20:03", "2026-12-31T20:10"], ["2027-01-01T00:01", "2027-01-01T00:10"],
  ]) assert.equal(nextViewerSlot(day, Date.parse(after + ":00+09:00")), Date.parse(expected + ":00+09:00"));
});

test("종료·미제공·실측 0명을 구분한다", () => {
  const live = { actualStartTime: "2026-12-31T10:30:00Z" };
  assert.deepEqual(liveReading(live), { viewers: null, status: "unavailable" });
  assert.deepEqual(liveReading({ ...live, concurrentViewers: "0" }), { viewers: 0, status: "measured" });
  assert.deepEqual(liveReading({ ...live, actualEndTime: "2026-12-31T11:00:00Z", concurrentViewers: "12" }), { status: "ended", endedAt: "2026-12-31T11:00:00Z" });
  assert.equal(liveReading(undefined).status, "not_live");
});

test("미측정 시각을 건너뛰고 직전 실측값에서 증가·감소·변화 없음을 계산한다", () => {
  const first = nextViewerSlot("2026-12-04", 0);
  const samples: ViewerSample[] = [32, null, 35, 0, 0].map((viewers, i) => ({
    scheduled_at: new Date(first + i * INTERVAL_MS).toISOString(), measured_at: new Date(first + i * INTERVAL_MS + 1000).toISOString(),
    status: viewers === null ? "unavailable" : "measured", viewers,
  }));
  assert.deepEqual(viewerRows(samples.reverse()).map(row => row.delta), [null, null, 3, -35, 0]);
});
