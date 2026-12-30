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
  courseId: string;
  google: Record<string, number>;
  name: string;
  start: string;
  end: string;
  budget: number;
  spend: Record<string, number>;
};
export type FlowItem = {
  id: string;
  revision: number;
  event_date: string;
  course_id: string | null;
  kind: "expense" | "google" | "meta";
  item_name: string;
  amount: number;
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
  item_name: string;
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
export type CardRecord = {
  id: string;
  kind: "start" | "advance";
  event_date: string;
  amount: number;
  revision: number;
  recorded_at: string;
};
export type FlowInput = {
  cardRecords?: CardRecord[];
  automatic?: Record<string, AutoExpense[]>;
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
  items?: FlowItem[];
};
export const CALL_SALES_COST_PER_PERSON = 850;
export type AutoExpense = {
  name: string;
  amount: number;
  kind: "calls" | "rent" | "recurring";
  note: string;
};
export const frequencies = [
  "daily",
  "weekly",
  "monthly",
  "month_end",
  "yearly",
] as const;
export const frequencyLabels = {
  daily: "매일",
  weekly: "매주",
  monthly: "매월",
  month_end: "매월 말일",
  yearly: "매년",
};
export type RecurringExpense = {
  id: string;
  revision: number;
  item_name: string;
  amount: number;
  frequency: (typeof frequencies)[number];
  start_date: string;
  end_date: string | null;
};
export function isExpenseDue(rule: RecurringExpense, day: string) {
  if (day < rule.start_date || (rule.end_date && day > rule.end_date))
    return false;
  if (rule.frequency === "daily") return true;
  if (rule.frequency === "weekly")
    return new Date(day).getUTCDay() === new Date(rule.start_date).getUTCDay();
  if (
    rule.frequency === "yearly" &&
    day.slice(5, 7) !== rule.start_date.slice(5, 7)
  )
    return false;
  const last = shift(day, 1).endsWith("-01");
  if (rule.frequency === "month_end") return last;
  const target = rule.start_date.slice(-2);
  return day.slice(-2) === target || (last && day.slice(-2) < target);
}
export function rentalSchedule(
  days: string[],
  entries: {
    entry_date: string;
    kind: string;
    title: string;
    amount: number;
  }[],
  items: FlowItem[],
  rules: RecurringExpense[] = [],
) {
  const charges: Record<string, AutoExpense[]> = {};
  const groups = new Map<string, typeof entries>();
  const clean = (s: string) => s.replace(/\s/g, "").replace(/월세|임대료/g, "");
  const rentStarts = new Map<string, string>();
  for (const rule of rules) {
    const rent = /월세|임대료/.test(rule.item_name);
    // Once a rent rule takes over, its end date must stop the historical estimate too.
    if (rent) {
      const key = clean(rule.item_name);
      const month = rule.start_date.slice(0, 7);
      if (month < (rentStarts.get(key) ?? "9999-99"))
        rentStarts.set(key, month);
    }
    for (const day of days) {
      if (!isExpenseDue(rule, day)) continue;
      const month = day.slice(0, 7);
      if (rent) {
        const key = clean(rule.item_name);
        if (
          entries.some(
            (e) =>
              e.kind === "expense" &&
              e.entry_date.startsWith(month) &&
              /월세|임대료/.test(e.title) &&
              clean(e.title) === key,
          ) ||
          items.some(
            (i) =>
              i.kind === "expense" &&
              i.event_date.startsWith(month) &&
              /월세|임대료/.test(i.item_name) &&
              clean(i.item_name) === key,
          )
        )
          continue;
      } else if (
        items.some(
          (i) =>
            i.kind === "expense" &&
            i.event_date === day &&
            i.item_name.trim() === rule.item_name &&
            i.amount === rule.amount,
        )
      )
        continue;
      (charges[day] ??= []).push({
        kind: "recurring",
        name: rule.item_name,
        amount: rule.amount,
        note: frequencyLabels[rule.frequency],
      });
    }
  }
  for (const entry of entries) {
    if (entry.kind !== "expense" || !/(월세|임대료)/.test(entry.title))
      continue;
    const key = clean(entry.title);
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  for (const [key, list] of groups) {
    list.sort((a, b) => a.entry_date.localeCompare(b.entry_date));
    for (const month of new Set(days.map((d) => d.slice(0, 7)))) {
      const actual = list.filter((e) => e.entry_date.startsWith(month));
      if (!actual.length && month >= (rentStarts.get(key) ?? "9999-99"))
        continue;
      const last = list
        .filter(
          (e) => e.entry_date.slice(0, 7) < month && e.title.includes("월세"),
        )
        .at(-1);
      const end = new Date(
        Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
      ).getUTCDate();
      const due = actual.length
        ? actual
        : last
          ? [
              {
                ...last,
                entry_date:
                  month +
                  "-" +
                  String(
                    Math.min(end, Number(last.entry_date.slice(-2))),
                  ).padStart(2, "0"),
              },
            ]
          : [];
      for (const row of due) {
        if (
          items.some(
            (i) =>
              i.kind === "expense" &&
              i.event_date.startsWith(month) &&
              /월세|임대료/.test(i.item_name) &&
              clean(i.item_name) === key,
          )
        )
          continue;
        (charges[row.entry_date] ??= []).push({
          name: row.title,
          amount: Number(row.amount),
          kind: "rent",
          note: actual.length ? "입출금 장부" : "최근 월세 기준",
        });
      }
    }
  }
  return charges;
}
export function dailyFlow(input: FlowInput) {
  const { today, days, ledger, opening } = input;
  const plans = input.ads.map((plan) => {
    const amounts = adSchedule(plan, today, days[days.length - 1]);
    let spent = 0,
      google = 0;
    for (const [day, amount] of Object.entries(plan.spend)) {
      if (day < plan.start || day > today) continue;
      spent += amount;
      google += plan.google[day] ?? 0;
    }
    return {
      ...plan,
      amounts,
      ratio: spent > 0 ? Math.max(0, Math.min(1, google / spent)) : 0.5,
    };
  });
  const start = input.cardRecords?.find((e) => e.kind === "start")?.event_date;
  const advances = (input.cardRecords ?? []).filter(
    (e) => e.kind === "advance",
  );
  // Accumulate over the entire history, including months outside the visible table.
  const changes = new Map<
    string,
    { actual: number; estimate: number; sent: number }
  >();
  function change(date: string) {
    const x = changes.get(date) ?? { actual: 0, estimate: 0, sent: 0 };
    changes.set(date, x);
    return x;
  }
  if (start)
    for (const p of plans)
      for (const [date, value] of Object.entries(p.amounts)) {
        if (date < start) continue;
        if (date <= today && Object.hasOwn(p.spend, date))
          change(date).actual += value;
        else change(date).estimate += value;
      }
  for (const transfer of advances)
    change(transfer.event_date).sent += transfer.amount;
  const cardDays = [...changes.keys()].sort();
  let cardIndex = 0,
    cardActual = 0,
    cardEstimate = 0,
    ownerTotal = 0;
  const byDay = new Map<string, FlowItem[]>();
  for (const item of input.items ?? []) {
    const group = byDay.get(item.event_date) ?? [];
    group.push(item);
    byDay.set(item.event_date, group);
  }
  let balance = opening ? opening.amount : null;
  const events = [...(input.events ?? []), ...advances];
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
    const details = byDay.get(day) ?? [];
    const expenses = details.filter((e) => e.kind === "expense");
    const automatic = input.automatic?.[day] ?? [];
    const calls = automatic
      .filter((e) => e.kind === "calls")
      .reduce((s, e) => s + e.amount, 0);
    const rent = automatic
      .filter((e) => e.kind === "rent")
      .reduce((s, e) => s + e.amount, 0);
    const recurring = automatic
      .filter((e) => e.kind === "recurring")
      .reduce((s, e) => s + e.amount, 0);
    const extra = expenses.reduce((s, e) => s + e.amount, 0);
    const ads = plans.flatMap((plan) => {
      const known = Object.hasOwn(plan.amounts, day);
      if (!known && !(day >= plan.start && day <= plan.end && day <= today))
        return [];
      const amount = plan.amounts[day] ?? 0;
      const estimated =
        known && (day > today || !Object.hasOwn(plan.spend, day));
      const google = estimated
        ? Math.round(amount * plan.ratio)
        : (plan.google[day] ?? 0);
      const meta = amount - google;
      return [
        {
          name: plan.name,
          courseId: plan.courseId,
          amount,
          estimated,
          known,
          google,
          meta,
        },
      ];
    });
    const ad = ads.reduce((sum, x) => sum + x.amount, 0);
    const google = ads.reduce((s, a) => s + a.google, 0);
    const meta = ad - google;
    while (cardIndex < cardDays.length && cardDays[cardIndex] <= day) {
      const entry = changes.get(cardDays[cardIndex++])!;
      cardActual += entry.actual;
      cardEstimate += entry.estimate;
      ownerTotal += entry.sent;
    }
    const cardActive = !!start && day >= start;
    const personal = cardActive ? ad : 0;
    const bankAd = ad - personal;
    const ownerAdvance = changes.get(day)?.sent ?? 0;
    const cardOutstanding = cardActual + cardEstimate - ownerTotal;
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
      income +
      borrowed -
      repaid -
      payout -
      bankAd -
      ownerAdvance -
      meals -
      dinner -
      trip -
      extra -
      recurring -
      calls -
      rent;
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
          else if (
            change.kind === "advance" ||
            (change.kind === "repayment" && change.paid)
          )
            balance -= change.amount;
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
      google,
      meta,
      personal,
      cardActive,
      cardActual,
      cardEstimate,
      ownerTotal,
      ownerAdvance,
      cardOutstanding,
      bankAd,
      extra,
      recurring,
      expenses,
      automatic,
      calls,
      rent,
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
