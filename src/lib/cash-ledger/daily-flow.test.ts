import test from "node:test";
import assert from "node:assert/strict";
import {
  dailyFlow,
  forecast,
  adSchedule,
  dates,
  type FlowInput,
} from "./daily-flow";

const input: FlowInput = {
  today: "2026-12-30",
  days: dates("2026-12-30", "2027-01-15"),
  opening: { day: "2026-10-01", amount: 1000000 },
  ledger: {
    "2026-11-20": { income: 300000, expense: 0 },
    "2026-12-30": { income: 0, expense: 50000 },
  },
  ads: [],
  holidays: ["2027-01-01"],
  webinars: ["2027-01-02", "2027-01-02"],
  trips: ["2027-01-02", "2027-01-02"],
  settlements: {
    "2027-01-15": {
      income: 3000000,
      payout: 2000000,
      missing: 0,
      estimated: true,
    },
  },
};
test("장부에 당일 추정 비용을 다시 차감하지 않고 주말·공휴일과 겹친 일정은 날짜별 한 번 계산", () => {
  const rows = dailyFlow(input);
  assert.equal(rows[0].booked, 1250000);
  assert.equal(rows[0].meals, 100000);
  assert.equal(rows[2].meals, 0);
  assert.equal(rows[3].net, -100000);
  assert.equal(rows[4].net, 0);
  const f = forecast(rows, input.today, "2027-01-15", 1250000);
  assert.equal(f.required, 1100000);
  assert.equal(f.balances.get("2027-01-15"), 1050000);
  assert.equal(f.incomplete, false);
});
test("광고 시작 전 제외, 당일까지 실제 집행, 잔여예산은 종료일까지 원 단위 배분", () => {
  const plan = {
    name: "강의",
    start: "2026-12-30",
    end: "2027-01-02",
    budget: 105,
    spend: { "2026-12-29": 90, "2026-12-30": 40 },
  };
  assert.deepEqual(adSchedule(plan, input.today, "2027-01-15"), {
    "2026-12-30": 40,
    "2026-12-31": 22,
    "2027-01-01": 22,
    "2027-01-02": 21,
  });
  assert.deepEqual(
    adSchedule({ ...plan, start: "2027-01-02" }, input.today, "2027-01-15"),
    { "2027-01-02": 105 },
  );
  assert.deepEqual(
    adSchedule({ ...plan, budget: 30 }, input.today, "2027-01-15"),
    { "2026-12-30": 40 },
  );
});
test("정산 미산정 시 잠정 수치 표시, 잔액 미설정 시 예상 잔액 계산 보류", () => {
  const f = forecast(
    dailyFlow({
      ...input,
      settlements: {
        "2027-01-15": {
          income: null,
          payout: 300000,
          missing: 1,
          estimated: true,
        },
      },
    }),
    input.today,
    "2027-01-15",
    null,
  );
  assert.equal(f.incomplete, true);
  assert.equal(f.required, 1500000);
  assert.equal(f.balances.get("2027-01-15"), null);
});
