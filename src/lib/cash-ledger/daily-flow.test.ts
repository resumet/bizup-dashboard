import test from "node:test";
import assert from "node:assert/strict";
import {
  dailyFlow,
  forecast,
  adSchedule,
  rentalSchedule,
  isExpenseDue,
  type RecurringExpense,
  type FlowItem,
  loanBalances,
  type CashEvent,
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
      incomeEstimated: true,
      payoutEstimated: true,
    },
  },
};
test("카드 시작일부터 모든 강의의 광고비를 누적하고 통장에서는 추가 지출과 자동 비용만 차감", () => {
  const items: FlowItem[] = [
    {
      event_date: "2026-12-31",
      revision: 1,
      id: "four",
      kind: "expense",
      course_id: null,
      item_name: "식자재",
      amount: 35000,
    },
  ];
  const plan = {
    courseId: "a",
    name: "A",
    start: input.today,
    end: "2026-12-31",
    budget: 200,
    google: { [input.today]: 70 },
    spend: { [input.today]: 100 },
  };
  const rows = dailyFlow({
    ...input,
    items,
    cardRecords: [
      {
        kind: "start",
        id: "start",
        revision: 1,
        event_date: "2026-12-31",
        recorded_at: "01",
        amount: 0,
      },
    ],
    ads: [plan, { ...plan, courseId: "b" }],
    automatic: {
      "2026-12-31": [
        { kind: "calls", amount: 850, name: "A", note: "" },
        { kind: "rent", amount: 20000, name: "월세", note: "" },
      ],
    },
  });
  assert.equal(rows[0].google, 140);
  assert.equal(rows[1].google, 140);
  assert.equal(rows[1].meta, 60);
  assert.equal(rows[0].bankAd, 200);
  assert.equal(rows[1].personal, 200);
  assert.equal(rows[1].bankAd, 0);
  assert.equal(rows[1].cardActual, 0);
  assert.equal(rows[1].cardEstimate, 200);
  assert.equal(rows[1].net, -155850);
  assert.equal(
    forecast(rows, input.today, "2026-12-31", 200000).balances.get(
      "2026-12-31",
    ),
    44150,
  );
});
const recurringRule: RecurringExpense = {
  id: "test",
  revision: 1,
  item_name: "서버 이용료",
  amount: 30000,
  frequency: "monthly",
  start_date: "2026-12-31",
  end_date: null,
};
test("월말과 윤년, 종료일을 포함한 정기 지출 주기", () => {
  const due =
    (
      frequency: RecurringExpense["frequency"],
      start_date: string,
      end_date: string | null = null,
    ) =>
    (day: string) =>
      isExpenseDue({ ...recurringRule, frequency, start_date, end_date }, day);
  assert.deepEqual(
    dates("2027-01-01", "2027-04-01").filter(due("monthly", "2027-01-31")),
    ["2027-01-31", "2027-02-28", "2027-03-31"],
  );
  assert.deepEqual(
    dates("2028-02-01", "2028-03-31").filter(due("month_end", "2028-02-12")),
    ["2028-02-29", "2028-03-31"],
  );
  assert.equal(due("yearly", "2028-02-29")("2029-02-28"), true);
  assert.deepEqual(
    input.days.filter(due("weekly", "2026-12-31", "2027-01-07")),
    ["2026-12-31", "2027-01-07"],
  );
  assert.equal(
    input.days.filter(due("daily", "2027-01-01", "2027-01-03")).length,
    3,
  );
});
test("같은 날 정기 지출을 합산하고 예상 잔액과 필요 자금에 반영", () => {
  const automatic = rentalSchedule(
    input.days,
    [],
    [],
    [
      recurringRule,
      { ...recurringRule, id: "2", amount: 5000, item_name: "구독" },
    ],
  );
  const rows = dailyFlow({ ...input, automatic });
  assert.equal(rows[1].recurring, 35000);
  assert.equal(rows[0].booked, dailyFlow(input)[0].booked);
  const base = forecast(dailyFlow(input), input.today, "2026-12-31", 1000000);
  const next = forecast(rows, input.today, "2026-12-31", 1000000);
  assert.equal(next.required, base.required + 35000);
  assert.equal(
    next.balances.get("2026-12-31"),
    base.balances.get("2026-12-31")! - 35000,
  );
});
test("등록한 월세가 자동 예상보다 우선하고 실지급과 중복되지 않는다", () => {
  const rent = { ...recurringRule, item_name: "사무실 임대료" };
  const prev = {
    entry_date: "2026-11-30",
    title: "사무실 월세",
    kind: "expense",
    amount: 12000,
  };
  const days = dates("2026-12-01", "2026-12-31");
  const plan = rentalSchedule(days, [prev], [], [rent]);
  assert.deepEqual(Object.keys(plan), ["2026-12-31"]);
  assert.equal(plan["2026-12-31"][0].amount, 30000);
  assert.deepEqual(
    rentalSchedule(
      ["2027-01-30"],
      [prev],
      [],
      [{ ...rent, end_date: "2026-12-31" }],
    ),
    {},
  );
  const actual = rentalSchedule(
    days,
    [prev, { ...prev, entry_date: "2026-12-27" }],
    [],
    [rent],
  );
  assert.deepEqual(Object.keys(actual), ["2026-12-27"]);
});
test("카드 시작일 전 선입금은 이월하고 미래 입금은 예정일부터 차감한다", () => {
  const record = { revision: 1, recorded_at: "01" };
  const rows = dailyFlow({
    ...input,
    cardRecords: [
      {
        ...record,
        kind: "start",
        id: "a",
        event_date: "2027-01-01",
        amount: 0,
      },
      {
        ...record,
        kind: "advance",
        id: "b",
        event_date: "2026-12-29",
        amount: 5000,
      },
      {
        ...record,
        kind: "advance",
        id: "c",
        event_date: "2026-12-31",
        amount: 7000,
      },
    ],
  });
  assert.equal(rows[0].booked, 1245000);
  assert.equal(rows[0].ownerTotal, 5000);
  assert.equal(rows[1].ownerAdvance, 7000);
  assert.equal(rows[1].net, dailyFlow(input)[1].net - 7000);
  assert.equal(rows[2].cardOutstanding, -12000);
});
test("조회 월 이전 사용액과 대표 입금을 이월하고 같은 날 여러 건의 선정산과 초과분을 반영", () => {
  const start = {
    kind: "start" as const,
    id: "a",
    revision: 1,
    event_date: "2026-11-01",
    recorded_at: "01",
    amount: 0,
  };
  const advance = {
    ...start,
    kind: "advance" as const,
    id: "b",
    event_date: input.today,
    amount: 80,
    recorded_at: "02",
  };
  const rows = dailyFlow({
    ...input,
    cardRecords: [start, advance, { ...advance, id: "c", amount: 60 }],
    ads: [
      {
        name: "A",
        courseId: "a",
        start: "2026-10-01",
        end: "2026-12-31",
        budget: 300,
        google: {},
        spend: { "2026-10-31": 100, "2026-11-30": 90, [input.today]: 30 },
      },
    ],
  });
  assert.equal(rows[0].cardActual, 120);
  assert.equal(rows[0].ownerAdvance, 140);
  assert.equal(rows[0].booked, 1250000 - 140);
  assert.equal(rows[0].net, -100140);
  assert.equal(rows[0].cardOutstanding, -20);
  assert.equal(rows[1].cardOutstanding, 60);
  assert.equal(rows[1].ownerTotal, 140);
});
test("최근 월세는 월말 보정하고 일회성 임대료와 실제 납부 기록은 중복하지 않는다", () => {
  const rent = {
    entry_date: "2026-12-31",
    kind: "expense",
    title: "스튜디오 월세",
    amount: 100,
  };
  const schedule = rentalSchedule(
    dates("2026-12-01", "2027-02-28"),
    [
      rent,
      { ...rent, title: "강의장 임대료" },
      { ...rent, entry_date: "2027-01-31", amount: 125 },
    ],
    [],
  );
  assert.equal(schedule["2026-12-31"].length, 2);
  assert.equal(schedule["2027-01-31"].length, 1);
  assert.equal(schedule["2027-02-28"][0].amount, 125);
});
test("오늘 실적이 없을 때만 오늘부터 배분하고 등록한 0원은 유지", () => {
  const plan = {
    courseId: "a",
    google: {},
    name: "강의",
    start: input.today,
    end: "2026-12-31",
    budget: 105,
    spend: {},
  };
  const rows = dailyFlow({ ...input, ads: [plan] });
  assert.equal(rows[0].ad, 53);
  assert.equal(rows[0].ads[0].estimated, true);
  assert.equal(rows[1].ad, 52);
  const recorded = dailyFlow({
    ...input,
    ads: [{ ...plan, spend: { [input.today]: 0 } }],
  });
  assert.equal(recorded[0].ads[0].estimated, false);
  assert.equal(recorded[1].ad, 105);
});
test("잔액 저장 이전 입출금은 중복되지 않고 저장 후 거래와 상환 계획만 반영", () => {
  const loan: CashEvent = {
    item_name: "차입 항목",
    revision: 1,
    kind: "loan",
    event_date: input.today,
    id: "a",
    loan_id: null,
    party: "차입처",
    amount: 500000,
    recorded_at: "01",
    ledger_net: 0,
    paid: false,
  };
  const snapshot: CashEvent = {
    ...loan,
    id: "b",
    kind: "balance",
    amount: 2000000,
    ledger_net: -50000,
    recorded_at: "02",
  };
  const repayment: CashEvent = {
    ...loan,
    id: "c",
    loan_id: "a",
    kind: "repayment",
    party: "수취인",
    event_date: "2027-01-15",
    amount: 100000,
    recorded_at: "03",
  };
  const events = [
    loan,
    snapshot,
    repayment,
    { ...loan, id: "d", amount: 200000, recorded_at: "04" },
  ];
  const rows = dailyFlow({ ...input, events });
  assert.equal(rows[0].booked, 2200000);
  assert.equal(rows[0].borrowed, 700000);
  assert.equal(rows.at(-1)?.net, 800000);
  assert.equal(loanBalances(events)[0].available, 400000);
  assert.equal(loanBalances(events)[0].remaining, 500000);
  const revised = events.map((e) =>
    e.id === "a"
      ? { ...e, amount: 400000, party: "수정 차입처", revision: 2 }
      : e,
  );
  const updated = loanBalances(revised)[0];
  assert.equal(updated.minimumPrincipal, 100000);
  assert.equal(updated.firstRepayment, "2027-01-15");
  assert.equal(updated.available, 300000);
  assert.equal(updated.records[0].party, repayment.party);
  assert.equal(dailyFlow({ ...input, events: revised })[0].booked, 2200000);
  assert.equal(
    dailyFlow({
      ...input,
      events: revised.filter((e) => e.kind !== "balance"),
    })[0].booked,
    1850000,
  );
  const paid = events.map((e) => (e.id === "c" ? { ...e, paid: true } : e));
  assert.equal(loanBalances(paid)[0].remaining, 400000);
  assert.equal(
    dailyFlow({ ...input, today: "2027-01-15", events: paid }).at(-1)?.booked,
    2100000,
  );
  assert.equal(
    dailyFlow({ ...input, today: "2027-01-15", events }).at(-1)?.booked,
    2200000,
  );
});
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
    courseId: "b",
    google: {},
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
          incomeEstimated: false,
          payoutEstimated: true,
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
