export const monthPath =
  "/services/course-operations/students-settlements/monthly";
export function shift(day: string, n: number) {
  return new Date(Date.parse(day + "T00:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function dates(from: string, until: string) {
  const result: string[] = [];
  for (let day = from; day <= until; day = shift(day, 1)) result.push(day);
  return result;
}
export type AdPlan = {
  name: string;
  start: string;
  end: string;
  budget: number;
  spend: Record<string, number>;
};
export function adSchedule(plan: AdPlan, today: string, until: string) {
  const amounts: Record<string, number> = {};
  let used = 0;
  for (const [day, value] of Object.entries(plan.spend)) {
    if (day < plan.start || day > today) continue;
    amounts[day] = value;
    used += value;
  }
  const first =
    plan.start > today
      ? plan.start
      : Object.hasOwn(amounts, today)
        ? shift(today, 1)
        : today;
  const count = 1 + (Date.parse(plan.end) - Date.parse(first)) / 86400000;
  const remaining = Math.max(0, plan.budget - used);
  if (count > 0 && remaining > 0) {
    dates(first, plan.end < until ? plan.end : until).forEach((day, i) => {
      amounts[day] =
        Math.floor(remaining / count) + (i < remaining % count ? 1 : 0);
    });
  }
  return amounts;
}
export type SettlementDay = {
  income: number | null;
  payout: number;
  missing: number;
  incomeEstimated: boolean;
  payoutEstimated: boolean;
};
export type LedgerDay = { income: number; expense: number };
export type CashEvent = {
  id: string;
  revision: number;
  kind: "balance" | "loan" | "repayment";
  event_date: string;
  party: string;
  amount: number;
  loan_id: string | null;
  paid: boolean;
  recorded_at: string;
  ledger_net: number;
};
export function loanBalances(events: CashEvent[]) {
  return events
    .filter((e) => e.kind === "loan")
    .map((loan) => {
      const records = events.filter((e) => e.loan_id === loan.id);
      const paid = records
        .filter((e) => e.paid)
        .reduce((s, e) => s + e.amount, 0);
      const scheduled = records
        .filter((e) => !e.paid)
        .reduce((s, e) => s + e.amount, 0);
      const firstRepayment = records.map((r) => r.event_date).sort()[0];
      return {
        ...loan,
        firstRepayment,
        minimumPrincipal: Math.max(1, paid + scheduled),
        records,
        paidAmount: paid,
        scheduled,
        remaining: loan.amount - paid,
        available: loan.amount - paid - scheduled,
      };
    });
}
export type FlowInput = {
  today: string;
  days: string[];
  opening: { day: string; amount: number } | null;
  ledger: Record<string, LedgerDay>;
  ads: AdPlan[];
  holidays: string[];
  webinars: string[];
  trips: string[];
  settlements: Record<string, SettlementDay>;
  events?: CashEvent[];
};
export function dailyFlow(input: FlowInput) {
  const { today, days, ledger, opening } = input;
  const plans = input.ads.map((plan) => ({
    name: plan.name,
    spend: plan.spend,
    amounts: adSchedule(plan, today, days[days.length - 1]),
  }));
  let balance = opening ? opening.amount : null;
  const events = input.events ?? [];
  const bookedDays = [
    ...new Set([
      ...Object.keys(ledger),
      ...events.map((e) => e.event_date),
      ...(opening ? [opening.day] : []),
    ]),
  ]
    .filter((d) => d <= today)
    .sort();
  let started = false;
  let cursor = 0;
  return days.map((day) => {
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    const meals =
      weekday > 0 && weekday < 6 && !input.holidays.includes(day) ? 100000 : 0;
    const dinner = input.webinars.includes(day) ? 50000 : 0;
    const trip = input.trips.includes(day) ? 50000 : 0;
    const ads = plans.flatMap((plan) =>
      Object.hasOwn(plan.amounts, day)
        ? [
            {
              name: plan.name,
              amount: plan.amounts[day],
              estimated: day > today || !Object.hasOwn(plan.spend, day),
            },
          ]
        : [],
    );
    const ad = ads.reduce((sum, x) => sum + x.amount, 0);
    const due = input.settlements[day];
    const payout = due?.payout ?? 0;
    const income = due?.income ?? 0;
    const unknown = !!due && (due.income == null || due.missing > 0);
    const items = events.filter((e) => e.event_date === day);
    const borrowed = items.reduce(
      (s, e) => s + (e.kind === "loan" ? e.amount : 0),
      0,
    );
    const repaid = items.reduce(
      (s, e) => s + (e.kind === "repayment" ? e.amount : 0),
      0,
    );
    const planned = items.some((e) => e.kind === "repayment" && !e.paid);
    const net =
      income + borrowed - repaid - payout - ad - meals - dinner - trip;
    const actual = ledger[day];
    while (cursor < bookedDays.length && bookedDays[cursor] <= day) {
      const date = bookedDays[cursor++];
      const entry = ledger[date];
      const delta = entry ? entry.income - entry.expense : 0;
      const changes = events
        .filter((e) => e.event_date === date)
        .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
      if (opening && date === opening.day && !started) started = true;
      if (started && balance != null) balance += delta;
      for (const change of changes) {
        if (change.kind === "balance") {
          balance = change.amount + delta - change.ledger_net;
          started = true;
        } else if (started && balance != null) {
          if (change.kind === "loan") balance += change.amount;
          else if (change.paid) balance -= change.amount;
        }
      }
    }
    return {
      day,
      weekday,
      meals,
      dinner,
      trip,
      ad,
      borrowed,
      repaid,
      planned,
      ads,
      payout,
      income,
      net,
      unknown,
      due,
      actual,
      booked: started && day <= today ? balance : null,
    };
  });
}
export type DailyRow = ReturnType<typeof dailyFlow>[number];
export function forecast(
  rows: DailyRow[],
  today: string,
  through: string,
  current: number | null,
  pending = 0,
) {
  let change = -pending,
    minimum = -pending,
    incomplete = false;
  const balances = new Map<string, number | null>();
  for (const row of rows) {
    if (row.day <= today) continue;
    change += row.net;
    if (row.day <= through) {
      minimum = Math.min(minimum, change);
      incomplete ||= row.unknown;
    }
    balances.set(row.day, current == null ? null : current + change);
  }
  return { balances, required: Math.max(0, -minimum), incomplete };
}
