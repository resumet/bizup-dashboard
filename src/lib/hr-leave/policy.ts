import type { HrLeaveRequest, HrLeaveStatus, HrSupportRecord, HrSupportType, HrSupportUnit } from "./types";

export function leaveDateRange(today: string, retroactive: boolean) {
  const [year, month, day] = today.split("-").map(Number);
  function offset(months: number) {
    const end = new Date(Date.UTC(year, month + months, 0));
    end.setUTCDate(Math.min(day, end.getUTCDate()));
    return end.toISOString().slice(0, 10);
  }
  return { min: retroactive ? offset(-6) : today, max: offset(2) };
}

export function validLeaveDate(date: string, today: string, retroactive: boolean) {
  const { min, max } = leaveDateRange(today, retroactive);
  const parsed = new Date(date);
  return date >= min && date <= max && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const koreaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });

export function isRetroactive(request: Pick<HrLeaveRequest, "leave_date" | "created_at">) {
  return request.leave_date < koreaDate.format(new Date(request.created_at));
}

export function annualLeaveDays(employmentStartDate: string, year: number) {
  const [startYear, startMonth] = employmentStartDate.split("-").map(Number);
  if (!startYear || !startMonth || year < startYear) return 0;
  if (year > startYear) return 12;
  return Math.max(0, Math.min(12, 13 - startMonth));
}
export function supportEarnedDays(type: HrSupportType, unit: HrSupportUnit) {
  if (type === "night_webinar") return 0.5;
  return unit === "full" ? 1 : 0.5;
}

export function isActiveStatus(status: HrLeaveStatus) {
  return status === "pending" || status === "approved";
}

export function leaveDaysForUnit(unit: string) {
  return unit === "full" ? 1 : 0.5;
}

export function leaveBalance(
  baseGranted: number,
  requests: Pick<HrLeaveRequest, "days" | "status">[],
  supportRecords: Pick<HrSupportRecord, "earned_days" | "status">[],
) {
  const extraGranted = supportRecords
    .filter((record) => record.status === "approved")
    .reduce((sum, record) => sum + Number(record.earned_days), 0);
  const used = requests
    .filter((request) => request.status === "approved")
    .reduce((sum, request) => sum + Number(request.days), 0);
  const pending = requests
    .filter((request) => request.status === "pending")
    .reduce((sum, request) => sum + Number(request.days), 0);
  return {
    baseGranted,
    extraGranted,
    used,
    pending,
    remaining: baseGranted + extraGranted - used,
    availableToRequest: baseGranted + extraGranted - used - pending,
  };
}
