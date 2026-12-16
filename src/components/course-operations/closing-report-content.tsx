import { ClosingReportDailyTable } from "./closing-report-daily-table";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { FreeApplicationSummary } from "./free-students-summary";
import Link from "next/link";
import { ClosingReportUtmTable } from "./closing-report-utm-table";
import type { CourseClosingReportData } from "@/lib/course-operations/closing-report-server";
import { ClosingReportApplicationDays } from "./closing-report-application-days";
import { ClosingReportYoutube } from "./closing-report-youtube";

export function ClosingReportContent({ courseId, webinarAt, report, headingAs: Heading = "h2" }: {
  courseId: string;
  webinarAt: string | null;
  report: CourseClosingReportData;
  headingAs?: "h2" | "h3";
}) {
  const dateHeadingId = `application-days-${courseId}`;
  const webinarDay = webinarAt ? toKoreaDate(webinarAt) : "";
  return (
    <>
      <FreeApplicationSummary summary={report.applicationSummary} total={report.applicantCount} liveDay={report.liveDay}
        campaign={{ start: report.ads?.start, webinarDay, failed: report.adsFailed }}
        id={`free-applications-${courseId}`} headingAs={Heading} title="무료수강생 신청내역" />
      <section aria-labelledby={dateHeadingId} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <Heading id={dateHeadingId} className="text-lg font-semibold">무료강의 신청일별 유료 결제자 수 <span className="ml-2 whitespace-nowrap text-sm">총 결제자 {report.totalPayers.toLocaleString("ko-KR")}명</span></Heading>
        {report.days.length > 0 ? (
          <ClosingReportApplicationDays days={report.days} payersByDay={report.payersByDay} webinarAt={webinarAt} />
        ) : report.hasRoster ? (
          <p className="text-sm text-muted-foreground">{report.applicantCount ? "무료 신청 명단에 유효한 신청일이 없습니다." : "저장된 명단에 무료 신청자가 없습니다."}</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            저장된 무료 신청 명단이 없습니다.{" "}
            <Link prefetch={false} className="underline underline-offset-4" href={`/services/course-operations/${courseId}/free-students`}>무료수강생 관리</Link>
          </p>
        )}
      </section>
      <ClosingReportYoutube
        headingId={`youtube-performance-${courseId}`}
        headingAs={Heading}
        channels={report.channels}
        unmatchedFees={report.unmatchedFees}
        hasRoster={report.hasRoster}
        loadFailed={report.channelLoadFailed}
      />
      <section aria-labelledby={`utm-results-${courseId}`} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <Heading id={`utm-results-${courseId}`} className="text-lg font-semibold">UTM별 신청·결제 결과</Heading>
        {report.utms.length ? <ClosingReportUtmTable rows={report.utms} totalRevenue={report.totalRevenue} />
          : <p className="text-sm text-muted-foreground">집계할 무료 신청자가 없습니다.</p>}
      </section>
      <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <Heading className="text-lg font-semibold">일별 광고비 및 UTM별 신청·결제 결과</Heading>
        <ClosingReportDailyTable ads={report.ads} adsFailed={report.adsFailed} liveDay={report.liveDay}
          dailyChannels={report.dailyChannels} totalRevenue={report.totalRevenue} webinarDay={webinarDay} />
        <table className="w-full max-w-xl text-sm tabular-nums">
          <caption className="pb-2 text-left text-base font-semibold">무료 신청일 미확인 결제자 · {report.undatedPayers.length.toLocaleString("ko-KR")}명</caption>
          <thead className="border-b bg-muted"><tr>
            <th scope="col" className="px-3 py-2 text-left">결제자 이름</th>
            <th scope="col" className="px-3 py-2 text-right">결제금액</th>
          </tr></thead>
          <tbody>{report.undatedPayers.map(({ name, amount }, index) =>
            <tr key={index} className="border-b">
              <td className="px-3 py-1.5">{name}</td>
              <td className="px-3 py-1.5 text-right">{amount.toLocaleString("ko-KR")}원</td>
            </tr>)}</tbody>
          <tfoot><tr className="font-semibold">
            <th scope="row" className="px-3 py-2 text-left">합계</th>
            <td className="px-3 py-2 text-right">{report.undatedPayers.reduce((sum, row) => sum + row.amount, 0).toLocaleString("ko-KR")}원</td>
          </tr></tfoot>
        </table>
      </section>
    </>
  );
}
