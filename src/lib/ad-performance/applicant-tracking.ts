import { DEFAULT_PAID_LANDING_RULES, parseMeaningTrackingApplyList } from "@/lib/admin/meaning-tracking";
import { applicantValue, type Applicant } from "@/lib/free-students/model";
import type { AdPerformanceTrackingImport } from "./types";

export function trackingFromApplicants(rows: readonly Applicant[], todayDate?: string, googleRows?: readonly Applicant[]): AdPerformanceTrackingImport {
  function applyDate(row: Applicant) {
    if (typeof row.appliedAt !== "string" || Number.isNaN(Date.parse(row.appliedAt))) throw new Error("신청일이 올바르지 않은 신청자가 있습니다. 무료 신청자 명단을 확인해 주세요.");
    return applicantValue("appliedAt", row.appliedAt);
  }
  const values = rows.map(row => [applyDate(row), row.inflowPath ?? "", row.mediaChannel ?? ""]);
  const counts: Record<string, number> = {};
  for (const row of googleRows ?? []) {
    const date = applyDate(row).slice(0, 10);
    values.push([date, DEFAULT_PAID_LANDING_RULES.channel, DEFAULT_PAID_LANDING_RULES.googleMedia]);
    counts[date] = (counts[date] ?? 0) + 1;
  }
  const tracking = parseMeaningTrackingApplyList([["신청일", "유입경로", "진행매체"], ...values], todayDate, DEFAULT_PAID_LANDING_RULES, true);
  if (!googleRows) return tracking;
  return { ...tracking, googleDedicatedCountsByDate: Object.fromEntries(
    Object.entries(counts).filter(([date]) => date <= tracking.bizupDbCumulativeDate!),
  ) };
}
