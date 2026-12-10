import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { ClosingReportApplicationDays } from "@/components/course-operations/closing-report-application-days";
import { ClosingReportYoutube } from "@/components/course-operations/closing-report-youtube";
import { summarizeClosingReport } from "@/lib/course-operations/closing-report";
import { loadClosingYoutubeContext } from "@/lib/course-operations/closing-report-channels";
import { loadPaidRosterSnapshot } from "@/lib/course-orders/server";
import { authorizeFreeStudents, FreeStudentsError, loadFreeStudents } from "@/lib/free-students/server";

export default async function ClosingReportPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const { admin, course, user } = await authorizeFreeStudents(courseId).catch(error => {
    if (error instanceof FreeStudentsError) {
      if (error.status === 401) redirect("/login");
      if ([400, 403, 404].includes(error.status)) notFound();
    }
    throw error;
  });
  const roster = await loadFreeStudents(admin, course.id);
  const applicants = roster?.rows ?? [];
  let report: ReturnType<typeof summarizeClosingReport> = { days: [], channels: [], unmatchedFees: 0 };
  let channelLoadFailed = false;
  if (applicants.length) {
    const [payments, youtube] = await Promise.all([
      loadPaidRosterSnapshot(admin, course.id, user.id),
      loadClosingYoutubeContext(admin, course.workspace_id, course.id, applicants).catch(error => {
        console.error("종료 보고서 유튜브 성과 조회 실패", error instanceof Error ? error.message : "조회 오류");
        return null;
      }),
    ]);
    channelLoadFailed = youtube === null;
    report = summarizeClosingReport(applicants, payments, youtube);
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{course.name} · 종료 보고서</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/services/reports/results" prefetch={false}>
              <List aria-hidden="true" />
              결과 보고서 목록
            </Link>
          </Button>
          <CourseHeaderActions courseId={course.id} />
        </div>
      </header>
      <section aria-labelledby="top-application-days" className="space-y-4 rounded-xl border bg-card p-5">
        <h2 id="top-application-days" className="text-lg font-semibold">무료강의 신청일별 유료 결제자 수</h2>
        {report.days.length > 0 ? (
          <ClosingReportApplicationDays days={report.days} webinarAt={course.free_webinar_at} />
        ) : roster ? (
          <p className="text-sm text-muted-foreground">{applicants.length ? "무료 신청 명단에 유효한 신청일이 없습니다." : "저장된 명단에 무료 신청자가 없습니다."}</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            저장된 무료 신청 명단이 없습니다.{" "}
            <Link className="underline underline-offset-4" href={`/services/course-operations/${course.id}/free-students`}>무료수강생 관리</Link>
          </p>
        )}
        {report.days.length > 0 && (
          <p className="text-xs text-muted-foreground">중복 신청은 명단에 기록된 최초 신청일에 한 명으로 집계합니다. 인원이 같으면 이른 날짜부터 표시합니다.</p>
        )}
      </section>
      <ClosingReportYoutube channels={report.channels} unmatchedFees={report.unmatchedFees} hasRoster={roster !== null} loadFailed={channelLoadFailed} />
    </main>
  );
}
