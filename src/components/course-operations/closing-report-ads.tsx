import type { CourseClosingReportData } from "@/lib/course-operations/closing-report-server";

const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const won = (value: number | null) => value === null ? "—" : `${number.format(value)}원`;

export function ClosingReportAds({ headingId, headingAs: Heading, performance, adsFailed, audienceFailed }:
  Pick<CourseClosingReportData, "performance" | "adsFailed" | "audienceFailed"> & {
    headingId: string;
    headingAs: "h2" | "h3";
  }) {
  const audience = [
    ["단톡방 인원", performance.chat],
    ["라이브 시작 참가자", performance.start],
    ["라이브 최대 참가자", performance.peak],
    ["라이브 종료 참가자", performance.end],
  ] as const;

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <Heading id={headingId} className="text-lg font-semibold">광고 성과</Heading>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0 overflow-x-auto">
          <table aria-label="매체별 집행 광고비와 단가" className="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th scope="col" className="px-1 sm:px-3 py-2 text-left">매체</th>
                <th scope="col" className="px-1 sm:px-3 py-2">집행 광고비</th>
                <th scope="col" className="px-1 sm:px-3 py-2" title="광고 접수 1건당 비용">CPL</th>
                <th scope="col" className="px-1 sm:px-3 py-2" title="광고 노출 1,000회당 비용">CPM</th>
              </tr>
            </thead>
            <tbody>
              {performance.channels.map(row => (
                <tr key={row.label} className="border-b last:border-b-0 last:bg-muted/40 last:font-semibold">
                  <th scope="row" className="px-1 sm:px-3 py-2.5 text-left">{row.label}</th>
                  <td className="px-1 sm:px-3 py-2.5">{won(row.spend)}</td>
                  <td className="px-1 sm:px-3 py-2.5">{won(row.cpl)}</td>
                  <td className="px-1 sm:px-3 py-2.5">{won(row.cpm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {adsFailed && <p className="mt-2 text-sm text-destructive">광고 성과를 불러오지 못했습니다.</p>}
        </div>
        <div>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border">
            {audience.map(([label, value]) => (
              <div key={label} className="bg-card px-3 py-3 sm:px-4">
                <dt className="text-xs text-muted-foreground sm:text-sm">{label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums sm:text-xl">
                  {value === null ? "—" : `${number.format(value)}명`}
                </dd>
              </div>
            ))}
          </dl>
          {audienceFailed && <p className="mt-2 text-sm text-destructive">웨비나 인원 일부를 불러오지 못했습니다.</p>}
        </div>
      </div>
    </section>
  );
}
