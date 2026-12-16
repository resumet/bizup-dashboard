import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/layout/back-link";
import { ClosingReportContent } from "@/components/course-operations/closing-report-content";
import { Button } from "@/components/ui/button";
import { loadCompletedCourseReports, type CourseClosingReportData } from "@/lib/course-operations/closing-report-server";
import { courseDetailPath, getCourseNavigationItems } from "@/lib/course-operations/course-menu";
import { formatWebinarDate } from "@/lib/course-operations/webinar-proximity";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createClient } from "@/lib/supabase/server";

const shortcutLabels = new Map([
  ["ad-landings", "광고 무료수강생"],
  ["students", "유료수강생 및 정산"],
  ["ads", "광고성과관리"],
]);

async function CourseResults({ courseId, webinarAt, report }: {
  courseId: string;
  webinarAt: string | null;
  report: Promise<CourseClosingReportData | null>;
}) {
  const data = await report;
  if (!data) {
    return (
      <p className="rounded-xl border p-5 text-sm">
        이 강의의 보고서를 불러오지 못했습니다.{" "}
        <Link href={`${courseDetailPath(courseId)}/closing-report`} prefetch={false} className="underline underline-offset-4">개별 보고서 열기</Link>
      </p>
    );
  }
  return <ClosingReportContent courseId={courseId} webinarAt={webinarAt} report={data} headingAs="h3" />;
}

export default async function ResultReportsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const sections = await loadCompletedCourseReports(await createClient(), user.id);
  if (!sections) notFound();

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-5 py-8 lg:px-8">
      <header className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <BackLink href="/services/reports" aria-label="보고서로 돌아가기" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">결과 보고서</h1>
      </header>
      {sections.length > 1 && (
        <details className="rounded-xl border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">강의 바로가기</summary>
          <nav aria-label="강의별 결과 보고서 바로가기" className="mt-3 grid gap-2 sm:grid-cols-2">
            {sections.map(({ course }) => (
              <a key={course.id} href={`#course-${course.id}`} className="w-fit text-sm text-primary underline underline-offset-4">
                {course.name} · {course.instructor_name} {formatDashboardCohort(course.cohort)}
              </a>
            ))}
          </nav>
        </details>
      )}
      {sections.length ? (
        <div className="space-y-10">
          {sections.map(({ course, report }) => (
            <section
              key={course.id}
              id={`course-${course.id}`}
              aria-labelledby={`course-title-${course.id}`}
              className="scroll-mt-6 space-y-4 border-t pt-7 first:border-0 first:pt-0"
            >
              <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                <h2 id={`course-title-${course.id}`} className="text-xl font-semibold tracking-tight">
                  <Link href={courseDetailPath(course.id)} prefetch={false} className="hover:underline underline-offset-4">{course.name}</Link>
                </h2>
                <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <div className="flex gap-1.5"><dt className="text-muted-foreground">강사</dt><dd>{course.instructor_name || "—"}</dd></div>
                  <div><dt className="sr-only">기수</dt><dd>{formatDashboardCohort(course.cohort)}</dd></div>
                  <div className="flex gap-1.5"><dt className="text-muted-foreground">웨비나</dt><dd>{formatWebinarDate(course.free_webinar_at)}</dd></div>
                </dl>
              </header>
              <nav aria-label={`${course.name} 관리 바로가기`} className="flex flex-wrap gap-2">
                {getCourseNavigationItems(course.id).filter(item => shortcutLabels.has(item.kind)).map(item => (
                  <Button key={item.kind} asChild variant="outline" size="sm">
                    <Link href={item.href} target="_blank" rel="noopener noreferrer" prefetch={false}>
                      {shortcutLabels.get(item.kind)}<span className="sr-only"> (새 창)</span>
                    </Link>
                  </Button>
                ))}
              </nav>
              <Suspense fallback={<p role="status" className="rounded-xl border p-5 text-sm text-muted-foreground">강의 결과를 불러오는 중입니다.</p>}>
                <CourseResults courseId={course.id} webinarAt={course.free_webinar_at} report={report} />
              </Suspense>
            </section>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed px-5 py-12 text-center text-sm text-muted-foreground">아직 완료된 강의가 없습니다.</p>
      )}
    </main>
  );
}
