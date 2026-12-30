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
  const first = plan.start > today ? plan.start : shift(today, 1);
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
  estimated: boolean;
};
export type LedgerDay = { income: number; expense: number };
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
};
export function dailyFlow(input: FlowInput) {
  const { today, days, ledger, opening } = input;
  const plans = input.ads.map((plan) => ({
    name: plan.name,
    amounts: adSchedule(plan, today, days[days.length - 1]),
  }));
  let balance = opening ? opening.amount : null;
  const bookedDays = Object.keys(ledger)
    .filter((d) => opening && d >= opening.day && d <= today)
    .sort();
  let cursor = 0;
  return days.map((day) => {
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    const meals =
      weekday > 0 && weekday < 6 && !input.holidays.includes(day) ? 100000 : 0;
    const dinner = input.webinars.includes(day) ? 50000 : 0;
    const trip = input.trips.includes(day) ? 50000 : 0;
    const ads = plans.flatMap((plan) =>
      plan.amounts[day] ? [{ name: plan.name, amount: plan.amounts[day] }] : [],
    );
    const ad = ads.reduce((sum, x) => sum + x.amount, 0);
    const due = input.settlements[day];
    const payout = due?.payout ?? 0;
    const income = due?.income ?? 0;
    const unknown = !!due && (due.income == null || due.missing > 0);
    const net = income - payout - ad - meals - dinner - trip;
    const actual = ledger[day];
    while (
      balance !== null &&
      cursor < bookedDays.length &&
      bookedDays[cursor] <= day
    ) {
      const entry = ledger[bookedDays[cursor++]];
      balance += entry.income - entry.expense;
    }
    return {
      day,
      weekday,
      meals,
      dinner,
      trip,
      ad,
      ads,
      payout,
      income,
      net,
      unknown,
      due,
      actual,
      booked: opening && day >= opening.day && day <= today ? balance : null,
    };
  });
}
export type DailyRow = ReturnType<typeof dailyFlow>[number];
export function forecast(
  rows: DailyRow[],
  today: string,
  through: string,
  current: number | null,
) {
  let change = 0,
    minimum = 0,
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
