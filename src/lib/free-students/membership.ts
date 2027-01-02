import type { Applicant } from "./model";

export function membership(value: Applicant["isNewUser"]) {
  const flag = String(value ?? "").trim().toLowerCase();
  if (["true", "1", "y", "yes", "예", "신규", "신규회원"].includes(flag)) return "신규회원";
  if (["false", "0", "n", "no", "아니오", "아니요", "기존", "기존회원", "기가입자"].includes(flag)) return "기존회원";
  return "미확인";
}

export type MembershipCounts = { total: number; existing: number; joined: number; unknown: number };

export function countMembership(flags: Record<string, number>): MembershipCounts {
  const counts = { total: 0, existing: 0, joined: 0, unknown: 0 };
  for (const [flag, count] of Object.entries(flags)) {
    const label = membership(flag);
    counts.total += count;
    if (label === "기존회원") counts.existing += count;
    else if (label === "신규회원") counts.joined += count;
    else counts.unknown += count;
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
  }), { total: 0, existing: 0, joined: 0, unknown: 0 });
}

const percent = new Intl.NumberFormat("ko-KR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
export function existingRate({ existing, total, unknown }: MembershipCounts) {
  return total > unknown ? percent.format(existing / total) : "—";
}
