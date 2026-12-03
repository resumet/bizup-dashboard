import assert from "node:assert/strict";
import test from "node:test";
import { liveReading, viewerRows, viewerSlots, type ViewerSample } from "./viewers";

test("한국시간 저녁 7시 30분부터 다음 날 자정까지 지정된 열네 시각을 사용한다", () => {
  const slots = viewerSlots("2026-12-31");
  assert.deepEqual(slots.map(s => s.label), ["19:30","19:40","19:50","20:00","20:15","20:30","20:45","21:00","21:30","22:00","22:30","23:00","23:30","다음 날 00:00"]);
  assert.equal(slots[0].at, Date.parse("2026-12-31T19:30:00+09:00"));
  assert.equal(slots[13].at, Date.parse("2027-01-01T00:00:00+09:00"));
});

test("종료·미제공·실측 0명을 구분한다", () => {
  const live = { actualStartTime: "2026-12-31T10:30:00Z" };
  assert.deepEqual(liveReading(live), { viewers: null, status: "unavailable" });
  assert.deepEqual(liveReading({ ...live, concurrentViewers: "0" }), { viewers: 0, status: "measured" });
  assert.equal(liveReading({ ...live, actualEndTime: "2026-12-31T11:00:00Z", concurrentViewers: "12" }).status, "not_live");
});

test("미측정 시각을 건너뛰고 직전 실측값에서 증가·감소·변화 없음을 계산한다", () => {
  const day = "2026-12-04", slots = viewerSlots(day);
  const samples: ViewerSample[] = [32, null, 35, 0, 0].map((viewers, i) => ({
    scheduled_at: new Date(slots[i].at).toISOString(), measured_at: new Date(slots[i].at + 1000).toISOString(),
    status: viewers === null ? "unavailable" : "measured", viewers,
  }));
  assert.deepEqual(viewerRows(day, samples.reverse()).slice(0, 6).map(row => row.delta), [null, null, 3, -35, 0, null]);
});
