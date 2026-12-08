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

export function FreeStudentsSummary({ rows }: { rows: Applicant[] }) {
  const { paths, channels, days, undated } = useMemo(() => summarizeApplicants(rows), [rows]);
  const peak = days.reduce((max, [, count]) => Math.max(max, count), 0);
  return <section aria-labelledby="free-students-summary" className="min-w-0 space-y-3">
    <div className="flex items-baseline justify-between gap-3">
      <h2 id="free-students-summary" className="text-lg font-semibold">무료 수강생 요약</h2>
      <span className="text-sm tabular-nums text-muted-foreground">전체 {number.format(rows.length)}명</span>
    </div>
    {rows.length ? <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_2fr]">
      <CategoryCounts title="유입경로별 인원" counts={paths} />
      <CategoryCounts title="매체/채널별 인원" counts={channels} />
      <figure className="min-w-0 rounded-xl border bg-card p-4 sm:col-span-2 xl:col-span-1">
        <figcaption className="mb-4 text-sm font-semibold">신청일별 인원 <span className="font-normal text-muted-foreground">(한국 시간)</span></figcaption>
        {days.length ? <div className="overflow-x-auto">
          <ol className="flex min-w-full w-max border-b pb-1">
            {days.map(([day, count]) => <li key={day} className="flex min-w-20 flex-1 flex-col items-center gap-1 px-1">
              <time dateTime={day} className="order-last whitespace-nowrap text-xs tabular-nums text-muted-foreground">{day}</time>
              <div className="flex h-40 w-full flex-col items-center justify-end">
                <span className="text-xs font-medium tabular-nums">{number.format(count)}명</span>
                <div aria-hidden="true" className="mt-1 min-h-px w-7 rounded-t-sm bg-sky-600 dark:bg-sky-400" style={{ height: `${count / peak * 82}%` }} />
              </div>
            </li>)}
          </ol>
        </div> : <p className="text-sm text-muted-foreground">신청일이 기록된 수강생이 없습니다.</p>}
        {undated > 0 && <p className="mt-3 text-xs text-muted-foreground">신청일 미확인 {number.format(undated)}명</p>}
      </figure>
    </div> : <p className="rounded-lg border py-5 text-center text-sm text-muted-foreground">집계할 무료 수강생이 없습니다.</p>}
  </section>;
}
