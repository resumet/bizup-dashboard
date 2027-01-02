import type { Applicant } from "./model";
import { paidApplicantChannel } from "./summary";

export function membership(value: Applicant["isNewUser"]) {
  const flag = String(value ?? "").trim().toLowerCase();
  if (["true", "1", "y", "yes", "예", "신규", "신규회원"].includes(flag)) return "신규회원";
  if (["false", "0", "n", "no", "아니오", "아니요", "기존", "기존회원", "기가입자"].includes(flag)) return "기존회원";
  return "미확인";
}

export type MembershipCounts = { total: number; existing: number; joined: number; unknown: number };

export const adPlatforms = ["메타", "구글"] as const;
export type PlatformMembership = Record<typeof adPlatforms[number], MembershipCounts>;
type MembershipApplicant = Pick<Applicant, "inflowPath" | "mediaChannel" | "isNewUser">;
export type MembershipGroup = MembershipApplicant & { applications: number };

function emptyCounts(): MembershipCounts {
  return { total: 0, existing: 0, joined: 0, unknown: 0 };
}

function add(counts: MembershipCounts, label: ReturnType<typeof membership>, count: number) {
  counts.total += count;
  if (label === "기존회원") counts.existing += count;
  else if (label === "신규회원") counts.joined += count;
  else counts.unknown += count;
}

export function membershipByChannel(rows: readonly (MembershipApplicant | MembershipGroup)[]) {
  const all = emptyCounts();
  const channels: PlatformMembership = { 메타: emptyCounts(), 구글: emptyCounts() };
  for (const row of rows) {
    const n = "applications" in row ? row.applications : 1;
    const label = membership(row.isNewUser);
    add(all, label, n);
    const platform = paidApplicantChannel(String(row.inflowPath ?? ""), String(row.mediaChannel ?? ""));
    if (platform) add(channels[platform], label, n);
  }
  return { all, channels };
}

export function countMembership(flags: Record<string, number>): MembershipCounts {
  const counts = emptyCounts();
  for (const [flag, count] of Object.entries(flags)) {
    add(counts, membership(flag), count);
  }
  return counts;
}

export function rosterMembership(rows: readonly Pick<Applicant, "isNewUser">[]) {
  const flags: Record<string, number> = Object.create(null);
  for (const row of rows) {
    const flag = String(row.isNewUser ?? "");
    flags[flag] = (flags[flag] ?? 0) + 1;
  }
  return countMembership(flags);
}

export function totalMembership(rows: readonly MembershipCounts[]): MembershipCounts {
  return rows.reduce((sum, row) => ({
    total: sum.total + row.total,
    existing: sum.existing + row.existing,
    joined: sum.joined + row.joined,
    unknown: sum.unknown + row.unknown,
  }), emptyCounts());
}

const percent = new Intl.NumberFormat("ko-KR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
export function membershipRate(count: number, total: number) {
  return total ? percent.format(count / total) : "—";
}
export function existingRate({ existing, total, unknown }: MembershipCounts) {
  return total > unknown ? membershipRate(existing, total) : "—";
}
