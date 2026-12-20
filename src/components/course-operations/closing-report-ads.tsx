import type { CourseClosingReportData } from "@/lib/course-operations/closing-report-server";

const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const won = (value: number | null) => value === null ? "—" : `${number.format(value)}원`;

function Comparison({ label, value, risk = false, multiple = false }: {
  label: string; value: number | null; risk?: boolean; multiple?: boolean;
}) {
  const display = value == null ? "—" : value.toLocaleString("ko-KR", {
    maximumFractionDigits: multiple ? 2 : 1,
  }) + (multiple ? "배" : "%");
  return <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
    <span className="break-keep">{label} <span className="whitespace-nowrap">{display}</span></span>
    {risk && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">위험</span>}
  </div>;
}

function Metric({ label, value, unit = "명", children }: {
  label: string; value: number | null; unit?: string; children?: React.ReactNode;
}) {
  return <div className={`min-w-0 rounded-lg border bg-muted/20 p-3 sm:p-4 ${unit === "원" ? "col-span-2 lg:col-span-1" : ""}`}>
    <dt className="break-keep text-xs font-medium sm:text-sm">{label}</dt>
    <dd className="mt-2 break-words text-lg font-semibold tabular-nums sm:text-xl">
      {value === null ? "—" : number.format(value) + unit}
    </dd>
    {children && <dd className="mt-2 space-y-1 text-xs tabular-nums text-muted-foreground">{children}</dd>}
  </div>;
}

export function ClosingReportAds({ headingId, headingAs: Heading, performance, outcomes, adPayers, adsFailed, audienceFailed }:
  Pick<CourseClosingReportData, "performance" | "outcomes" | "adPayers" | "adsFailed" | "audienceFailed"> & {
    headingId: string;
    headingAs: "h2" | "h3";
  }) {
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <Heading id={headingId} className="text-lg font-semibold">광고 성과</Heading>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0 overflow-x-auto">
          <table aria-label="매체별 집행 광고비와 단가" className="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th scope="col" className="px-1 sm:px-3 py-2 text-left">매체</th>
                <th scope="col" className="px-1 sm:px-3 py-2">집행 광고비</th>
                <th scope="col" className="px-1 sm:px-3 py-2" title="광고 접수 1건당 비용">CPL</th>
                <th scope="col" className="px-1 sm:px-3 py-2" title="광고 노출 1,000회당 비용">CPM</th>
                <th scope="col" className="px-1 sm:px-3 py-2" title="최초 신청 유입 매체 기준">결제자</th>
              </tr>
            </thead>
            <tbody>
              {performance.channels.map(row => (
                <tr key={row.label} className="border-b last:border-b-0 last:bg-muted/40 last:font-semibold">
                  <th scope="row" className="px-1 sm:px-3 py-2.5 text-left">{row.label}</th>
                  <td className="px-1 sm:px-3 py-2.5">{won(row.spend)}</td>
                  <td className="px-1 sm:px-3 py-2.5">{won(row.cpl)}</td>
                  <td className="px-1 sm:px-3 py-2.5">{won(row.cpm)}</td>
                  <td className="px-1 sm:px-3 py-2.5">{adPayers ? number.format(adPayers[row.label]) + "명" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {adsFailed && <p className="mt-2 text-sm text-destructive">광고 성과를 불러오지 못했습니다.</p>}
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <Metric label="전체 DB 접수" value={outcomes.database} unit="건" />
          <Metric label="단톡방 인원" value={performance.chat}>
            <Comparison label="DB 대비" value={outcomes.chatToDb} />
            {performance.peakChat !== performance.chat && performance.peakChat !== null &&
              <div>최대 {number.format(performance.peakChat)}명</div>}
          </Metric>
        </dl>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Metric label="라이브 시작 참가자" value={performance.start} />
        <Metric label="라이브 최대 참가자" value={performance.peak}>
          <Comparison label="DB 대비" value={outcomes.liveToDb} risk={outcomes.lowDb} />
          <Comparison label="톡방 최대 대비" value={outcomes.liveToChat} risk={outcomes.lowChat} />
        </Metric>
        <Metric label="라이브 종료 참가자" value={performance.end}>
          <Comparison label="톡방 최대 대비" value={outcomes.endToChat} />
        </Metric>
        <Metric label="결제 인원" value={outcomes.payments}>
          <Comparison label="DB 대비" value={outcomes.paymentToDb} />
          <Comparison label="톡방 대비" value={outcomes.paymentToChat} />
          <Comparison label="라이브 대비" value={outcomes.paymentToLive} />
        </Metric>
        <Metric label="전체 매출" value={outcomes.revenue} unit="원">
          <Comparison label="광고비 대비" value={outcomes.revenueMultiple} multiple />
        </Metric>
      </dl>
      {audienceFailed && <p className="text-sm text-destructive">웨비나 인원 일부를 불러오지 못했습니다.</p>}
    </section>
  );
}
