import { applicantValue, formatApplicantDateTime, type Applicant } from "./model";

function addCount(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

type SummaryApplicant = Pick<Applicant, "inflowPath" | "mediaChannel" | "appliedAt">;

function inflowLabel(row: SummaryApplicant) {
  const value = row.inflowPath;
  const path = typeof value === "boolean" ? applicantValue("inflowPath", value) : value?.trim() || "미기재";
  if (path.replace(/\s/gu, "") !== "그로스임팩트") return path;
  const medium = String(row.mediaChannel ?? "").trim().toLowerCase();
  if (medium === "메타" || medium === "meta") return "그로스임팩트 (메타)";
  if (medium === "구글" || medium === "google") return "그로스임팩트 (구글)";
  return "그로스임팩트 (매체 미확인)";
}

function ranked(counts: Map<string, number>) {
  return Array.from(counts).sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b, "ko"));
}

export function summarizeApplicants(rows: readonly SummaryApplicant[], liveDay: string | null) {
  const paths = new Map<string, number>();
  const days = new Map<string, number>();
  if (liveDay && rows.length) days.set(liveDay, 0);
  let undated = 0;
  for (const row of rows) {
    addCount(paths, inflowLabel(row));
    const day = formatApplicantDateTime(row.appliedAt).slice(0, 10);
    if (day) addCount(days, day);
    else undated++;
  }
  return { paths: ranked(paths), days: Array.from(days).sort(([a], [b]) => a.localeCompare(b)), undated };
}
