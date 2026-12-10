import Link from "next/link";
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
  return (
    <>
      <section aria-labelledby={dateHeadingId} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <Heading id={dateHeadingId} className="text-lg font-semibold">무료강의 신청일별 유료 결제자 수</Heading>
        {report.days.length > 0 ? (
          <ClosingReportApplicationDays days={report.days} webinarAt={webinarAt} />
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
    </>
  );
}
