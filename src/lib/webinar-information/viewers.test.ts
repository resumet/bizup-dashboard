import assert from "node:assert/strict";
import test from "node:test";
import { liveReading, viewerRows, nextViewerSlot, viewerSchedule, viewerStartAt, type ViewerSample } from "./viewers";

test("기존 기록의 19:20 시작과 10분 간격을 보존한다", () => {
  const day = "2026-12-31";
  for (const [after, expected] of [
    ["2026-12-30T10:00", "2026-12-31T19:20"], ["2026-12-31T19:20", "2026-12-31T19:20"],
    ["2026-12-31T20:03", "2026-12-31T20:10"], ["2027-01-01T00:01", "2027-01-01T00:10"],
  ]) assert.equal(nextViewerSlot(viewerSchedule(day), Date.parse(after + ":00+09:00")), Date.parse(expected + ":00+09:00"));
});

test("강의 시각 또는 선택한 한국 시각 10분 전부터 5분마다 측정한다", () => {
  const day = "2026-12-31";
  const webinarAt = day + "T11:02:00Z"; // 한국시간 20:02
  for (const [choice, first] of [["course", "19:52"], ["10:30", "10:20"], ["19:30", "19:20"]] as const) {
    const schedule = viewerSchedule(day, viewerStartAt(day, webinarAt, choice));
    const slot = Date.parse(day + "T" + first + ":00+09:00");
    assert.equal(nextViewerSlot(schedule, 0), slot);
    assert.equal(nextViewerSlot(schedule, slot), slot);
    assert.equal(nextViewerSlot(schedule, slot + 1), slot + 300_000);
    assert.equal(nextViewerSlot(schedule, slot + 600_001), slot + 900_000);
  }
  const midnight = viewerSchedule(day, viewerStartAt(day, "2026-12-30T15:03:00Z", "course"));
  assert.equal(midnight.first, Date.parse("2026-12-30T23:53:00+09:00"));
  assert.equal(nextViewerSlot(midnight, Date.parse(day + "T00:00:00+09:00")), Date.parse(day + "T00:03:00+09:00"));
});

test("종료·미제공·실측 0명을 구분한다", () => {
  const live = { actualStartTime: "2026-12-31T10:30:00Z" };
  assert.deepEqual(liveReading(live), { viewers: null, status: "unavailable" });
  assert.deepEqual(liveReading({ ...live, concurrentViewers: "0" }), { viewers: 0, status: "measured" });
  assert.deepEqual(liveReading({ ...live, actualEndTime: "2026-12-31T11:00:00Z", concurrentViewers: "12" }), { status: "ended", endedAt: "2026-12-31T11:00:00Z" });
  assert.equal(liveReading(undefined).status, "not_live");
});

test("미측정 시각을 건너뛰고 직전 실측값에서 증가·감소·변화 없음을 계산한다", () => {
  const { first, interval } = viewerSchedule("2026-12-04", "2026-12-04T19:30:00+09:00");
  const samples: ViewerSample[] = [32, null, 35, 0, 0].map((viewers, i) => ({
    scheduled_at: new Date(first + i * interval).toISOString(), measured_at: new Date(first + i * interval + 1000).toISOString(),
    status: viewers === null ? "unavailable" : "measured", viewers,
  }));
  assert.deepEqual(viewerRows(samples.reverse()).map(row => row.delta), [null, null, 3, -35, 0]);
});
