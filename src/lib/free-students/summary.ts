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

export function paidApplicantChannel(source: string, medium: string): "메타" | "구글" | null {
  const path = source.replace(/\s/gu, "").toLowerCase();
  const platform = ["그로스임팩트", "grossimpact", "퍼널", "자체광고", "광고", "bizupclass.net"].includes(path)
    ? medium.replace(/\s/gu, "").toLowerCase() : path;
  if (["google", "구글", "구글광고"].includes(platform)) return "구글";
  if (["meta", "메타", "메타광고"].includes(platform)) return "메타";
  return null;
}

export function courseApplicantCounts(rows: readonly Pick<Applicant, "inflowPath" | "mediaChannel">[]) {
  const paid = { 메타: 0, 구글: 0 };
  const channels = new Map<string, number>();
  let organic = 0;
  for (const row of rows) {
    const source = typeof row.inflowPath === "string" ? row.inflowPath.trim() : "";
    const medium = typeof row.mediaChannel === "string" ? row.mediaChannel.trim() : "";
    const platform = paidApplicantChannel(source, medium);
    if (platform) {
      paid[platform]++;
      continue;
    }
    const explicit = /^(오가닉|organic)$/iu.test(source);
    if (!explicit && !/^(유튜브|youtube|인스타그램|인스타|instagram)$/iu.test(medium)) continue;
    organic++;
    const channel = explicit ? medium : source;
    if (channel && channel !== "-") addCount(channels, channel);
  }
  return { paid, organic, topChannels: ranked(channels).slice(0, 2) };
}

function pairLabel(row: SummaryApplicant) {
  const path = String(row.inflowPath ?? "").trim() || "유입정보 없음";
  const medium = String(row.mediaChannel ?? "").trim();
  const channel = /^(meta|메타)$/iu.test(medium) ? "메타" : /^(google|구글)$/iu.test(medium) ? "구글" : medium;
  return path + " · " + (channel || "미기재");
}

export function summarizeApplicants(rows: readonly SummaryApplicant[], liveDay: string | null, groupBy: "path" | "pair" = "path") {
  const paths = new Map<string, number>();
  const days = new Map<string, number>();
  if (liveDay && rows.length) days.set(liveDay, 0);
  let undated = 0;
  for (const row of rows) {
    addCount(paths, groupBy === "pair" ? pairLabel(row) : inflowLabel(row));
    const day = formatApplicantDateTime(row.appliedAt).slice(0, 10);
    if (day) addCount(days, day);
    else undated++;
  }
  return { paths: ranked(paths), days: Array.from(days).sort(([a], [b]) => a.localeCompare(b)), undated };
}
