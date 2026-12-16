import { calendarDays } from "@/lib/course-operations/closing-report-daily";
import type { CourseClosingReportData } from "@/lib/course-operations/closing-report-server";

const number = new Intl.NumberFormat("ko-KR");
const share = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 2 });

function relativeDay(day: string, reference: string) {
  const offset = (Date.parse(day) - Date.parse(reference)) / 86_400_000;
  if (offset === 0) return "당일";
  return `${number.format(Math.abs(offset))}일 ${offset < 0 ? "전" : "후"}`;
}

export function ClosingReportDailyTable({ report, webinarDay }: { report: CourseClosingReportData; webinarDay: string }) {
  const { ads, adsFailed, dailyChannels, totalRevenue } = report;
  if (!ads) return <p className="text-sm text-muted-foreground">
    {adsFailed ? "광고 성과 데이터를 불러오지 못했습니다." : "이 강의에 연결된 광고 시작일이 없습니다."}
  </p>;
  const spend = new Map(ads.rows.map(row => [row.metric_date, row]));
  const end = [ads.start, report.liveDay ?? "", ...spend.keys(), ...dailyChannels.keys()].sort().at(-1)!;
  const days = calendarDays(ads.start, end);
  if (dailyChannels.has("")) days.push("");
  return <div className="overflow-x-auto">
    <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
      <caption className="caption-bottom pt-2 text-left text-xs text-muted-foreground">
        신청은 최초 신청일, 결제는 결제일 기준입니다. 기여율은 해당 행의 결제금액을 강의 전체 결제금액으로 나눈 값입니다. 광고비가 기록되지 않은 날은 —로 표시합니다.
      </caption>
      <thead className="border-b bg-muted"><tr>
        {["날짜", "메타 광고비", "구글 광고비", "유입경로 · 매체", "무료 신청자", "결제자", "결제금액", "전체 매출 기여율"].map(label =>
          <th scope="col" key={label} className="px-3 py-2">{label}</th>)}
      </tr></thead>
      {days.map(day => {
        const channels = dailyChannels.get(day);
        const platforms = ["메타", "구글"];
        const labels = [...platforms, ...Array.from(channels?.keys() ?? []).filter(label => !platforms.includes(label)).sort((a, b) => a.localeCompare(b, "ko"))];
        const costs = spend.get(day);
        return <tbody key={day} className="border-b">
          {labels.map((label, index) => {
            const counts = channels?.get(label);
            const revenue = counts?.revenue ?? 0;
            return <tr key={label} className="hover:bg-muted/40">
              {index === 0 && <>
                <th rowSpan={labels.length} scope="rowgroup" className="px-3 py-2 align-top">
                  {day || "날짜 미확인"}
                  {day && <div className="mt-1 space-y-0.5 text-xs font-normal text-muted-foreground">
                    {webinarDay && <div>웨비나 {relativeDay(day, webinarDay)}</div>}
                    <div>광고 시작 {relativeDay(day, ads.start)}</div>
                  </div>}
                </th>
                <td rowSpan={labels.length} className="px-3 py-2 align-top">{costs ? number.format(costs.meta_spend) + "원" : "—"}</td>
                <td rowSpan={labels.length} className="px-3 py-2 align-top">{costs ? number.format(costs.google_spend) + "원" : "—"}</td>
              </>}
              <th scope="row" className="px-3 py-1.5 font-medium">{label}</th>
              <td className="px-3">{number.format(counts?.applicants ?? 0)}명</td>
              <td className="px-3">{number.format(counts?.payers ?? 0)}명</td>
              <td className="px-3">{number.format(revenue)}원</td>
              <td className="px-3">{totalRevenue > 0 ? share.format(revenue / totalRevenue) : "—"}</td>
            </tr>;
          })}
        </tbody>;
      })}
    </table>
  </div>;
}
