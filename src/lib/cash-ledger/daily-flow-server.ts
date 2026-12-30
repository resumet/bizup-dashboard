import "server-only";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { createAdminClient } from "@/lib/supabase/admin";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { settlementPeriods } from "@/lib/course-settlements/monthly-flow";
import { loadMonthlyFlow } from "@/lib/course-settlements/monthly-flow-server";
import { koreanHolidaysForDates } from "@/lib/shared-calendar/holidays";
import {
  dailyFlow,
  dates,
  shift,
  type AdPlan,
  rentalSchedule,
  CALL_SALES_COST_PER_PERSON,
  type CashEvent,
  type CardRecord,
  type FlowItem,
  type RecurringExpense,
  type LedgerDay,
  type SettlementDay,
} from "./daily-flow";

async function pages<T>(
  query: (
    start: number,
    end: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const rows: T[] = [];
  for (let i = 0; ; i += 500) {
    const { data, error } = await query(i, i + 499);
    if (error || !data) throw error ?? new Error("Missing rows");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}
export async function loadDailyFlow(ws: string, today: string, month: string) {
  const current = today.slice(0, 7);
  const next = settlementPeriods(current)!.next;
  const through = next + "-15";
  const from = (month < current ? month : current) + "-01";
  const until = shift(
    settlementPeriods(month > next ? month : next)!.next + "-01",
    -1,
  );
  // Only the selected past month is needed, never load the intervening history.
  const days = dates(current + "-01", until);
  if (month < current)
    days.unshift(
      ...dates(from, shift(settlementPeriods(month)!.next + "-01", -1)),
    );
  const db = createAdminClient();
  const [
    settings,
    entries,
    courses,
    dashboards,
    events,
    reports,
    holidays,
    cashEvents,
    cardRecords,
    items,
    recurringExpenses,
  ] = await Promise.all([
    db
      .from("cash_ledger_settings")
      .select("start_date,opening_balance")
      .eq("workspace_id", ws)
      .maybeSingle(),
    pages((a, b) =>
      db
        .from("cash_ledger_entries")
        .select("entry_date,kind,amount,title")
        .eq("workspace_id", ws)
        .lte("entry_date", today)
        .order("id")
        .range(a, b),
    ),
    pages((a, b) =>
      db
        .from("courses")
        .select("id,name,instructor_name,cohort,free_webinar_at,status")
        .eq("workspace_id", ws)
        .order("id")
        .range(a, b),
    ),
    pages((a, b) =>
      db
        .from("ad_performance_dashboard_summaries")
        .select("id,course_id,start_date,end_date,total_budget")
        .eq("workspace_id", ws)
        .eq("service_scope", "bizup")
        .lte("start_date", until)
        .order("id")
        .range(a, b),
    ),
    pages((a, b) =>
      db
        .from("shared_calendar_events")
        .select(
          "event_date,title,meeting_type:shared_calendar_meeting_types!shared_calendar_events_meeting_type_id_workspace_id_fkey(name)",
        )
        .eq("workspace_id", ws)
        .gte("event_date", from)
        .lte("event_date", until)
        .order("id")
        .range(a, b),
    ),
    pages((a, b) =>
      db
        .from("business_trip_reports")
        .select("document->>from,document->>until")
        .eq("workspace_id", ws)
        .order("id")
        .range(a, b),
    ),
    koreanHolidaysForDates(days),
    pages<CashEvent>((a, b) =>
      db
        .from("cash_flow_events")
        .select(
          "id,revision,kind,event_date,amount,party,item_name,loan_id,paid,recorded_at,ledger_net",
        )
        .eq("workspace_id", ws)
        .order("event_date")
        .order("recorded_at")
        .order("id")
        .range(a, b)
        .returns<CashEvent[]>(),
    ),
    pages<CardRecord>((a, b) =>
      db
        .from("cash_flow_ad_cards")
        .select("id,kind,event_date,amount,revision,recorded_at")
        .eq("workspace_id", ws)
        .order("event_date")
        .order("recorded_at")
        .order("id")
        .range(a, b)
        .returns<CardRecord[]>(),
    ),
    pages<FlowItem>((a, b) =>
      db
        .from("cash_flow_items")
        .select("id,revision,event_date,course_id,kind,item_name,amount")
        .eq("kind", "expense")
        .eq("workspace_id", ws)
        .gte("event_date", from)
        .lte("event_date", until)
        .order("created_at")
        .order("id")
        .range(a, b)
        .returns<FlowItem[]>(),
    ),
    pages<RecurringExpense>((a, b) =>
      db
        .from("cash_flow_recurring_expenses")
        .select("id,revision,item_name,amount,frequency,start_date,end_date")
        .eq("workspace_id", ws)
        .order("start_date")
        .order("id")
        .range(a, b)
        .returns<RecurringExpense[]>(),
    ),
  ]);
  if (settings.error) throw settings.error;
  const opening = settings.data
    ? {
        day: settings.data.start_date,
        amount: Number(settings.data.opening_balance),
      }
    : null;
  const ledger: Record<string, LedgerDay> = {};
  for (const entry of entries) {
    const row = (ledger[entry.entry_date] ??= { income: 0, expense: 0 });
    if (entry.kind === "income") row.income += Number(entry.amount);
    else row.expense += Number(entry.amount);
  }
  const trips = new Set<string>();
  for (const event of events) {
    const type = Array.isArray(event.meeting_type)
      ? event.meeting_type[0]
      : event.meeting_type;
    if (
      /출장|외근/.test(event.title + " " + (type?.name ?? "")) &&
      !/취소/.test(event.title)
    )
      trips.add(event.event_date);
  }
  for (const report of reports)
    for (const day of days)
      if (report.from <= day && day <= (report.until || report.from))
        trips.add(day);
  const webinars = courses
    .filter(
      (c) => !["canceled", "on_hold"].includes(c.status) && c.free_webinar_at,
    )
    .map((c) => toKoreaDate(c.free_webinar_at));
  const plans = new Map<string, AdPlan>();
  for (const c of sortByNearestWebinar(courses)) {
    const d = dashboards.find((d) => d.course_id === c.id);
    if (!d) continue;
    const end =
      d.end_date || (c.free_webinar_at ? toKoreaDate(c.free_webinar_at) : "");
    plans.set(d.id, {
      courseId: c.id,
      google: {},
      name: [c.instructor_name, c.name, c.cohort ? c.cohort + "기" : ""]
        .filter(Boolean)
        .join(" · "),
      start: d.start_date,
      end: ["canceled", "on_hold"].includes(c.status) ? "" : end,
      budget: Number(d.total_budget),
      spend: {},
    });
  }
  const settlements: Record<string, SettlementDay> = {};
  const automatic = rentalSchedule(days, entries, items, recurringExpenses);
  const eligible = sortByNearestWebinar(courses).filter(
    (c) =>
      c.free_webinar_at &&
      !["canceled", "on_hold"].includes(c.status) &&
      days.includes(shift(toKoreaDate(c.free_webinar_at), -1)),
  );
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  await Promise.all([
    (async () => {
      if (!eligible.length) return;
      const costs = await pages((a, b) =>
        db
          .from("course_costs")
          .select("course_id,name,gross_amount")
          .in(
            "course_id",
            eligible.map((c) => c.id),
          )
          .is("deleted_at", null)
          .neq("status", "CANCELED")
          .order("id")
          .range(a, b),
      );
      const charges = await Promise.all(
        eligible.map(async (c) => {
          const day = shift(toKoreaDate(c.free_webinar_at), -1);
          const name = c.instructor_name + " · " + c.name;
          const saved = costs.filter(
            (x) =>
              x.course_id === c.id &&
              x.name.replace(/\s/g, "").includes("콜세일즈"),
          );
          if (saved.length)
            return {
              day,
              name,
              note: "등록 비용",
              amount: saved.reduce((s, x) => s + Number(x.gross_amount), 0),
            };
          const { data, error } = await db
            .from("course_free_students")
            .select("rows")
            .eq("course_id", c.id)
            .maybeSingle();
          if (error) throw error;
          const count = new Set(
            (data?.rows ?? [])
              .map((r: { phone?: string }) =>
                normalizeOrderStudentPhone(String(r.phone ?? "")),
              )
              .filter(Boolean),
          ).size;
          return {
            day,
            name,
            note:
              count.toLocaleString("ko-KR") +
              "명 × " +
              CALL_SALES_COST_PER_PERSON.toLocaleString("ko-KR") +
              "원",
            amount: count * CALL_SALES_COST_PER_PERSON,
          };
        }),
      );
      for (const { day, ...charge } of charges)
        (automatic[day] ??= []).push({ ...charge, kind: "calls" });
    })(),
    (async () => {
      if (!plans.size) return;
      const metrics = await pages((a, b) =>
        db
          .from("ad_performance_dashboard_metrics")
          .select("dashboard_id,metric_date,google_spend,meta_spend")
          .in("dashboard_id", [...plans.keys()])
          .lte("metric_date", today)
          .order("dashboard_id")
          .order("metric_date")
          .range(a, b),
      );
      for (const m of metrics) {
        if (m.google_spend == null && m.meta_spend == null) continue;
        const plan = plans.get(m.dashboard_id)!;
        plan.google[m.metric_date] = Math.round(Number(m.google_spend));
        plan.spend[m.metric_date] = Math.round(
          Number(m.google_spend) + Number(m.meta_spend),
        );
      }
    })(),
    ...months.map(async (m) => {
      const { nova, payouts, totals } = await loadMonthlyFlow(
        ws,
        settlementPeriods(m)!,
      );
      const future = m + "-15" > today;
      settlements[m + "-15"] = {
        income: nova?.amount ?? null,
        payout: future ? totals.unpaid : totals.total,
        missing: payouts.filter((p) => p.amount == null && (!future || !p.paid))
          .length,
        incomeEstimated: !!nova?.calculated,
        payoutEstimated: payouts.some(
          (p) => !p.confirmed && (!future || !p.paid),
        ),
      };
    }),
  ]);
  const rows = dailyFlow({
    days,
    today,
    ledger,
    opening,
    ads: [...plans.values()],
    cardRecords,
    items,
    automatic,
    holidays: Object.keys(holidays),
    webinars,
    trips: [...trips],
    settlements,
    events: cashEvents,
  });
  const currentBalance = rows.find((row) => row.day === today)?.booked ?? null;
  return {
    rows,
    today,
    month,
    through,
    currentBalance,
    recurringExpenses,
    cardRecords,
    cashEvents,
    lastEntry: Object.keys(ledger).sort().at(-1) ?? opening?.day ?? null,
  };
}
