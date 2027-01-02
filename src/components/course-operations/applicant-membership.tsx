import { existingRate, type MembershipCounts } from "@/lib/free-students/membership";

export function ApplicantMembership({ counts, unit }: { counts: MembershipCounts; unit: "명" | "건" }) {
  const number = (n: number) => n.toLocaleString("ko-KR") + unit;
  const metrics = [
    ["기가입자 비율", existingRate(counts)],
    ["전체 신청", number(counts.total)],
    ["기가입자", number(counts.existing)],
    ["신규 가입자", number(counts.joined)],
    ["가입 여부 미확인", number(counts.unknown)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-5">
      {metrics.map(([label, value], i) => (
        <div key={label} className={i === 0
          ? "col-span-2 bg-sky-50 p-4 text-sky-800 md:col-span-1 dark:bg-sky-950 dark:text-sky-200"
          : "bg-card p-4"}>
          <dt className="text-sm font-medium">{label}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
