import { calendarDays } from "@/lib/course-operations/closing-report-daily";
import { relativeApplicationDayLabel } from "@/lib/course-operations/closing-report-chart";
import { useMemo, type ReactNode } from "react";
import type { Applicant } from "@/lib/free-students/model";
import { summarizeApplicants } from "@/lib/free-students/summary";
import { membershipByChannel } from "@/lib/free-students/membership";
import { ChannelMembership } from "./channel-membership";
import { ApplicantMembership } from "./applicant-membership";

const number = new Intl.NumberFormat("ko-KR");

function CategoryCounts({ title, counts, total }: { title: string; counts: [string, number][]; total?: number }) {
  return <div className="min-w-0 rounded-xl border bg-card p-4">
    <h3 className="mb-3 text-sm font-semibold">{title}{total !== undefined && <span className="ml-2 whitespace-nowrap font-normal text-muted-foreground">전체 {number.format(total)}명</span>}</h3>
    <dl className={total === undefined ? "max-h-56 divide-y overflow-y-auto" : "divide-y"}>
      {counts.map(([label, count]) => <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-sm">
        <dt className="min-w-0 break-words">{label}</dt>
        <dd className="shrink-0 font-medium tabular-nums">{number.format(count)}명</dd>
      </div>)}
    </dl>
  </div>;
}

export function FreeStudentsSummary({ rows, liveDay }: { rows: Applicant[]; liveDay: string | null }) {
  const summary = useMemo(() => summarizeApplicants(rows, liveDay, "pair"), [rows, liveDay]);
  const { all, channels } = useMemo(() => membershipByChannel(rows), [rows]);
  return <FreeApplicationSummary summary={summary} total={rows.length} liveDay={liveDay}>
    <ApplicantMembership counts={all} unit="명" />
    <ChannelMembership channels={channels} unit="명" />
  </FreeApplicationSummary>;
}

export function FreeApplicationSummary({ summary, total, liveDay, campaign, children, id = "free-students-summary", title = "무료 수강생 요약", headingAs: Heading = "h2" }: {
  summary: ReturnType<typeof summarizeApplicants>;
  total: number;
  liveDay: string | null;
  campaign?: { start?: string; webinarDay: string; failed: boolean };
  children?: ReactNode;
  id?: string;
  title?: string;
  headingAs?: "h2" | "h3";
}) {
  const { paths, undated } = summary;
  const daily = new Map(summary.days);
  const end = summary.days.at(-1)?.[0] ?? "";
  const days = campaign ? calendarDays(campaign.start ?? "", end).map(day => [day, daily.get(day) ?? 0] as const) : summary.days;
  const peak = days.reduce((max, [, count]) => Math.max(max, count), 0);
  const chart = (
      <figure className="min-w-0 rounded-xl border bg-card p-4">
        <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-semibold">신청일별 인원 <span className="font-normal text-muted-foreground">(한국 시간)</span></span>
          <span className="flex gap-3 text-xs text-muted-foreground">
            {peak > 0 && <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="size-2 rounded-sm bg-red-600" />최다 신청일</span>}
            {liveDay && <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="size-2 rounded-sm bg-yellow-400" />라이브일</span>}
          </span>
        </figcaption>
        {days.length ? <div className="overflow-x-auto">
          <ol className="flex w-max gap-1 border-b pb-1">
            {days.map(([day, count]) => {
              const isPeak = count > 0 && count === peak;
              const isLive = day === liveDay;
              const description = [day, `${number.format(count)}명`, isPeak && "최다 신청일", isLive && "라이브일"].filter(Boolean).join(" · ");
              const color = isPeak && isLive ? "bg-linear-to-r from-red-600 from-50% to-yellow-400 to-50%"
                : isLive ? "bg-yellow-400" : isPeak ? "bg-red-600" : "bg-sky-600 dark:bg-sky-400";
              return <li key={day} title={description} aria-label={description} className={`flex flex-col items-center gap-1 ${campaign ? "min-w-6" : "min-w-10"}`}>
                <time dateTime={day} className="order-last whitespace-nowrap text-xs tabular-nums text-muted-foreground">{campaign?.webinarDay ? relativeApplicationDayLabel((Date.parse(day) - Date.parse(campaign.webinarDay)) / 86_400_000) : day.slice(5).replace("-", "/")}</time>
                <div className="flex h-40 w-full flex-col items-center justify-end">
                  <span className="text-xs font-medium tabular-nums">{number.format(count)}명</span>
                  <div aria-hidden="true" className={`mt-1 min-h-0.5 ${campaign ? "w-2" : "w-9"} rounded-t-sm ${color}`} style={{ height: `${peak ? count / peak * 82 : 0}%` }} />
                </div>
              </li>;
            })}
          </ol>
        </div> : <p className="text-sm text-muted-foreground">{campaign?.failed ? "광고 시작일을 불러오지 못했습니다." : campaign && !campaign.start ? "등록된 광고 시작일이 없습니다." : "표시할 신청일이 없습니다."}</p>}
        {undated > 0 && <p className="mt-3 text-xs text-muted-foreground">신청일 미확인 {number.format(undated)}명</p>}
      </figure>
  );
  const empty = <p className="rounded-lg border py-5 text-center text-sm text-muted-foreground">집계할 무료 수강생이 없습니다.</p>;
  if (campaign) return <div className="grid min-w-0 items-stretch gap-3 md:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]">
    <CategoryCounts title="유입경로별 인원" counts={paths} total={total} />
    <div className="min-w-0 space-y-3">{total ? chart : empty}{children}</div>
  </div>;
  return <section aria-labelledby={id} className="min-w-0 space-y-3">
    <Heading id={id} className="text-lg font-semibold">{title}</Heading>
    {children}
    {total ? <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]">
      <CategoryCounts title="유입경로 · 매체/채널별 인원" counts={paths} />{chart}
    </div> : empty}
  </section>;
}
