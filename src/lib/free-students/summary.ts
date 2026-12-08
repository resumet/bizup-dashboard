import { applicantValue, formatApplicantDateTime, type Applicant } from "./model";

function addCount(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function category(value: Applicant["inflowPath"]) {
  if (typeof value === "boolean") return applicantValue("inflowPath", value);
  return value?.trim() || "미기재";
}

function ranked(counts: Map<string, number>) {
  return Array.from(counts).sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b, "ko"));
}

export function summarizeApplicants(rows: readonly Applicant[]) {
  const paths = new Map<string, number>();
  const channels = new Map<string, number>();
  const days = new Map<string, number>();
  let undated = 0;
  for (const row of rows) {
    addCount(paths, category(row.inflowPath));
    addCount(channels, category(row.mediaChannel));
    const day = formatApplicantDateTime(row.appliedAt).slice(0, 10);
    if (day) addCount(days, day);
    else undated++;
  }
  return { paths: ranked(paths), channels: ranked(channels), days: Array.from(days).sort(([a], [b]) => a.localeCompare(b)), undated };
}
