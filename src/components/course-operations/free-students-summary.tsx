import { useMemo } from "react";
import type { Applicant } from "@/lib/free-students/model";
import { summarizeApplicants } from "@/lib/free-students/summary";

const number = new Intl.NumberFormat("ko-KR");

function CategoryCounts({ title, counts }: { title: string; counts: [string, number][] }) {
  return <div className="min-w-0 rounded-xl border bg-card p-4">
    <h3 className="mb-3 text-sm font-semibold">{title}</h3>
    <dl className="max-h-56 divide-y overflow-y-auto">
      {counts.map(([label, count]) => <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-sm">
        <dt className="min-w-0 break-words">{label}</dt>
        <dd className="shrink-0 font-medium tabular-nums">{number.format(count)}명</dd>
      </div>)}
    </dl>
  </div>;
}

export function FreeStudentsSummary({ rows, liveDay }: { rows: Applicant[]; liveDay: string | null }) {
  const summary = useMemo(() => summarizeApplicants(rows, liveDay), [rows, liveDay]);
  return <FreeApplicationSummary summary={summary} total={rows.length} liveDay={liveDay} />;
}

export function FreeApplicationSummary({ summary, total, liveDay, id = "free-students-summary", title = "무료 수강생 요약", headingAs: Heading = "h2" }: {
  summary: ReturnType<typeof summarizeApplicants>;
  total: number;
  liveDay: string | null;
  id?: string;
  title?: string;
  headingAs?: "h2" | "h3";
}) {
  const { paths, days, undated } = summary;
  const peak = days.reduce((max, [, count]) => Math.max(max, count), 0);
  return <section aria-labelledby={id} className="min-w-0 space-y-3">
    <div className="flex items-baseline justify-between gap-3">
      <Heading id={id} className="text-lg font-semibold">{title}</Heading>
      <span className="text-sm tabular-nums text-muted-foreground">전체 {number.format(total)}명</span>
    </div>
    {total ? <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]">
      <CategoryCounts title="유입경로별 인원" counts={paths} />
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
              return <li key={day} title={description} aria-label={description} className="flex min-w-10 flex-col items-center gap-1">
                <time dateTime={day} className="order-last whitespace-nowrap text-xs tabular-nums text-muted-foreground">{day.slice(5).replace("-", "/")}</time>
                <div className="flex h-40 w-full flex-col items-center justify-end">
                  <span className="text-xs font-medium tabular-nums">{number.format(count)}명</span>
                  <div aria-hidden="true" className={`mt-1 min-h-0.5 w-9 rounded-t-sm ${color}`} style={{ height: `${peak ? count / peak * 82 : 0}%` }} />
                </div>
              </li>;
            })}
          </ol>
        </div> : <p className="text-sm text-muted-foreground">신청일이 기록된 수강생이 없습니다.</p>}
        {undated > 0 && <p className="mt-3 text-xs text-muted-foreground">신청일 미확인 {number.format(undated)}명</p>}
      </figure>
    </div> : <p className="rounded-lg border py-5 text-center text-sm text-muted-foreground">집계할 무료 수강생이 없습니다.</p>}
  </section>;
}
