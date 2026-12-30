import type { MonthlyAnalysis } from "./engine";
import { estimatedSettlementFees } from "@/lib/tools/settlement-calculator";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";

export type MonthlyOrder = {
  course_id: string;
  courses: {
    name: string;
    instructor_name: string;
    cohort: number | null;
    free_webinar_at: string | null;
  };
  payment_completed_at: string | null;
  payment_date: string | null;
  refund_date: string | null;
  current_amount: number;
  refund_amount: number;
  payment_amount: number;
  status: string;
};

export function estimateNova(month: string, orders: MonthlyOrder[]) {
  const groups = new Map<string, MonthlyOrder["courses"] & { cents: number }>();
  for (const order of orders) {
    const paid = (order.payment_completed_at || order.payment_date)?.slice(
      0,
      7,
    );
    const returned = order.refund_date?.slice(0, 7) || paid;
    const refund = Number(order.refund_amount);
    const status = order.status.replace(/\s/g, "");
    const gross =
      refund > 0
        ? Number(order.payment_amount)
        : status === "결제완료"
          ? Number(order.current_amount)
          : 0;
    const received = paid === month ? gross : 0;
    const reversed = returned === month ? refund : 0;
    if (!received && !reversed) continue;
    const group = groups.get(order.course_id) ?? { ...order.courses, cents: 0 };
    group.cents += Math.round(received * 100) - Math.round(reversed * 100);
    groups.set(order.course_id, group);
  }
  if (!groups.size) return null;
  const rows = sortByNearestWebinar([...groups.values()]).map((course) => {
    const tossSales = course.cents / 100;
    const fees = estimatedSettlementFees(tossSales);
    const pgFee = Math.round(fees.pg);
    const systemNovaFee = Math.round(fees.fee);
    return {
      instructor: course.instructor_name,
      courseName: course.name + (course.cohort ? ` (${course.cohort}기)` : ""),
      tossSales,
      pgFee,
      systemNovaFee,
      additionalServiceFee: null,
      settlementAmount: tossSales - pgFee - systemNovaFee,
    };
  });
  return {
    estimated: true,
    verified: false,
    calculated: true,
    adjustment: 0,
    rows,
    amount: rows.reduce((sum, row) => sum + row.settlementAmount, 0),
  };
}

export function settlementPeriods(month: string) {
  if (!/^[12]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, index] = month.split("-").map(Number);
  const offset = (delta: number) =>
    new Date(Date.UTC(year, index - 1 + delta, 1)).toISOString().slice(0, 7);
  const sales = offset(-1);
  const webinar = offset(-2);
  return {
    month,
    sales,
    webinar,
    next: offset(1),
    start: webinar + "-01T00:00:00+09:00",
    end: sales + "-01T00:00:00+09:00",
  };
}

export function novaSummary(
  analysis: Pick<
    MonthlyAnalysis,
    "comparisons" | "instructorResults" | "totals" | "allMatched"
  >,
) {
  const reported = analysis.comparisons.find(
    (item) => item.key === "settlementAmount",
  )?.summaryValue;
  const amount = reported ?? analysis.totals.settlementAmount;
  return {
    estimated: false,
    amount,
    verified: analysis.allMatched,
    calculated: reported == null,
    adjustment: amount - analysis.totals.settlementAmount,
    rows: analysis.instructorResults.map(
      ({
        instructor,
        tossSales,
        pgFee,
        systemNovaFee,
        additionalServiceFee,
        settlementAmount,
      }) => ({
        courseName: null,
        instructor,
        tossSales,
        pgFee,
        systemNovaFee,
        additionalServiceFee,
        settlementAmount,
      }),
    ),
  };
}

export function summarizeFlow(
  incoming: number | null,
  rows: { amount: number | null; confirmed: boolean; paid: boolean }[],
) {
  let confirmed = 0,
    estimated = 0,
    missing = 0,
    unpaid = 0;
  for (const row of rows) {
    if (row.amount == null) {
      missing++;
      continue;
    }
    if (row.confirmed) confirmed += row.amount;
    else estimated += row.amount;
    if (!row.paid) unpaid += row.amount;
  }
  const total = confirmed + estimated;
  return {
    confirmed,
    estimated,
    missing,
    unpaid,
    total,
    difference: incoming == null || missing ? null : incoming - total,
  };
}
