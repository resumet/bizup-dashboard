import type { MonthlyAnalysis } from "./engine";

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
