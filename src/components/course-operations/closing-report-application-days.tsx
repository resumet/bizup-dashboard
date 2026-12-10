import { closingReportChartDays, relativeApplicationDayLabel } from "@/lib/course-operations/closing-report-chart";

const dayStyles = {
  regular: { bar: "bg-slate-500 dark:bg-slate-400", label: "text-muted-foreground" },
  eve: { bar: "bg-amber-500", label: "font-semibold text-amber-800 dark:text-amber-300" },
  webinar: { bar: "bg-sky-600", label: "font-semibold text-sky-800 dark:text-sky-300" },
};

export function ClosingReportApplicationDays({ days, webinarAt }: {
  days: readonly { day: string; count: number }[];
  webinarAt: string | null;
}) {
  const series = closingReportChartDays(days, webinarAt);
  if (!series) return <p className="text-sm text-muted-foreground">웨비나 날짜를 입력하면 신청일별 결제자 수를 확인할 수 있습니다.</p>;
  if (!series.length) return <p className="text-sm text-muted-foreground">웨비나 2일 후까지 무료강의를 신청한 사람 중 유료 결제자가 없습니다.</p>;
  const maximum = series.reduce((largest, point) => Math.max(largest, point.count), 1);

  return (
    <figure className="min-w-0" aria-label="무료강의 신청일별 유료 결제자 수">
      <div tabIndex={0} role="region" aria-label="일별 결제자 수 막대차트" className="overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
        <ol className="grid auto-cols-[minmax(3.5rem,1fr)] grid-flow-col pt-6 pb-1 text-center text-xs tabular-nums">
          {series.map(({ day, offset, count }) => {
            const style = offset === 0 ? dayStyles.webinar : offset === -1 ? dayStyles.eve : dayStyles.regular;
            const label = relativeApplicationDayLabel(offset);
            const people = `${count.toLocaleString("ko-KR")}명`;
            const detail = `${day}, 웨비나 ${label}, 유료 결제자 ${people}`;
            return (
              <li key={day} title={detail}>
                <span className="sr-only">{detail}</span>
                <div aria-hidden="true" className="flex h-32 items-end justify-center border-b border-border">
                  <div className={`relative w-3/5 max-w-12 rounded-t-sm ${style.bar}`} style={{ height: `${count / maximum * 100}%` }}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap pb-1 font-medium">{people}</span>
                  </div>
                </div>
                <time aria-hidden="true" dateTime={day} className={`mt-2 block whitespace-nowrap ${style.label}`}>{label}</time>
              </li>
            );
          })}
        </ol>
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">날짜는 웨비나 당일을 기준으로 표시합니다. 막대는 해당 날짜에 무료강의를 처음 신청한 사람 중 유료 결제자 수를 나타냅니다.</figcaption>
    </figure>
  );
}
