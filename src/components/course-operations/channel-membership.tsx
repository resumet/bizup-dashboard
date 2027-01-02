import {
  adPlatforms, membershipRate, type MembershipCounts, type PlatformMembership,
} from "@/lib/free-students/membership";

const segments = [
  { key: "joined", label: "신규", color: "bg-teal-500 dark:bg-teal-400" },
  { key: "existing", label: "기가입", color: "bg-indigo-600 dark:bg-indigo-400" },
  { key: "unknown", label: "미확인", color: "bg-slate-400" },
] as const;

function number(value: number, unit: "건" | "명") {
  return value.toLocaleString("ko-KR") + unit;
}

export function MembershipBar({ counts, unit, compact = false }: {
  counts: MembershipCounts; unit: "명" | "건"; compact?: boolean;
}) {
  if (!counts.total) return <p className="text-sm text-muted-foreground">{compact ? "—" : "신청 내역 없음"}</p>;
  const parts = segments.filter(part => part.key !== "unknown" || counts.unknown > 0);
  return (
    <div className={compact ? "min-w-36 space-y-1" : "space-y-3"}>
      <div aria-hidden="true" className={`flex overflow-hidden rounded-full ${compact ? "h-1.5" : "h-3"}`}>
        {parts.map(({ key, color }) => (
          <span key={key} className={color} style={{ flex: counts[key] }} />
        ))}
      </div>
      <dl className={compact ? "flex flex-wrap justify-between gap-x-2 text-xs" : "flex flex-wrap justify-between gap-3"}>
        {parts.map(({ key, color, label }) => (
          <div key={key} className="flex flex-wrap items-center gap-x-1.5 tabular-nums"
            title={label + " " + number(counts[key], unit)}>
            <dt className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <span aria-hidden="true" className={`size-2 rounded-full ${color}`} />
              <span className={compact && key !== "unknown" ? "sr-only" : undefined}>{label}</span>
            </dt>
            <dd className="flex flex-wrap items-baseline gap-x-1.5">
              <strong className={compact ? "font-medium" : "text-lg font-semibold"}>
                {membershipRate(counts[key], counts.total)}
              </strong>
              <span className={compact ? "sr-only" : "text-sm text-muted-foreground"}>{number(counts[key], unit)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function ChannelMembership({ channels, unit }: { channels: PlatformMembership; unit: "명" | "건" }) {
  return (
    <div className="grid min-w-0 gap-3 lg:grid-cols-2">
      {adPlatforms.map(platform => (
        <figure key={platform} className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
          <figcaption className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">{platform} 광고</span>
            <span className="text-sm tabular-nums text-muted-foreground">전체 {number(channels[platform].total, unit)}</span>
          </figcaption>
          <MembershipBar counts={channels[platform]} unit={unit} />
        </figure>
      ))}
    </div>
  );
}
