import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Suspense } from "react";
import { BackLink } from "@/components/layout/back-link";
import { ClosingReportContent } from "@/components/course-operations/closing-report-content";
import { Button } from "@/components/ui/button";
import { loadCompletedCourseReports, type CourseClosingReportData } from "@/lib/course-operations/closing-report-server";
import { courseDetailPath, getCourseNavigationItems } from "@/lib/course-operations/course-menu";
import { firstPayerMetrics } from "@/lib/course-operations/closing-report-daily";
import { toKoreaDate } from "@/lib/course-operations/schedule";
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

async function OverallSummary({ sections }: { sections: NonNullable<Awaited<ReturnType<typeof loadCompletedCourseReports>>> }) {
  const metrics = await Promise.all(sections.map(async ({ course, report }) => {
    const data = await report;
    return data && firstPayerMetrics(data.dailyChannels, course.free_webinar_at ? toKoreaDate(course.free_webinar_at) : "", data.ads);
  }));
  const cards = [
    { title: "첫 결제자 무료 신청일 평균", values: metrics.map(m => m?.offset), days: true },
    { title: "메타 첫 결제자 신청일까지 평균 광고비", values: metrics.map(m => m?.meta.cost), days: false },
    { title: "구글 첫 결제자 신청일까지 평균 광고비", values: metrics.map(m => m?.google.cost), days: false },
  ];
  return <dl aria-label="전체 요약" className="grid gap-3 md:grid-cols-3">{cards.map(card => {
    const values = card.values.filter((value): value is number => value != null);
    const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    const rounded = mean === null ? null : Number(mean.toFixed(card.days ? 1 : 0));
    const label = rounded === null ? "—" : !card.days ? rounded.toLocaleString("ko-KR") + "원"
      : rounded === 0 ? "D-Day" : `D${rounded > 0 ? "+" : ""}${rounded}`;
    return <div key={card.title} className="rounded-xl border bg-card p-4">
      <dt className="text-sm">{card.title}</dt><dd className="mt-2 text-xl font-semibold">{label}</dd>
      <dd className="mt-1 text-xs text-muted-foreground">집계 강의 {values.length.toLocaleString("ko-KR")}개</dd>
    </div>;
  })}</dl>;
}

export default async function ResultReportsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const sections = await loadCompletedCourseReports(await createClient(), user.id);
  if (!sections) notFound();

  return (
    <main className="min-w-0 w-full space-y-6 px-5 py-8 lg:px-8">
      <header className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <BackLink href="/services/reports" aria-label="보고서로 돌아가기" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">결과 보고서</h1>
      </header>
      <Suspense fallback={<p role="status">전체 요약 집계 중…</p>}>
        <OverallSummary sections={sections} />
      </Suspense>
      {sections.length ? (
        <div className="space-y-3">
          {sections.map(({ course, report }) => (
            <details
              key={course.id}
              id={`course-${course.id}`}
              aria-labelledby={`course-title-${course.id}`}
              className="group/course min-w-0 rounded-xl border bg-card"
            >
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 p-4 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                <h2 id={`course-title-${course.id}`} className="text-xl font-semibold tracking-tight">
                  <Link href={courseDetailPath(course.id)} prefetch={false} className="hover:underline underline-offset-4">{course.name}</Link>
                </h2>
                <dl className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <div className="flex gap-1.5"><dt className="text-muted-foreground">강사</dt><dd>{course.instructor_name || "—"}</dd></div>
                  <div><dt className="sr-only">기수</dt><dd>{formatDashboardCohort(course.cohort)}</dd></div>
                  <div className="flex gap-1.5"><dt className="text-muted-foreground">웨비나</dt><dd>{formatWebinarDate(course.free_webinar_at)}</dd></div>
                </dl>
                <ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open/course:rotate-180" />
              </summary>
              <div className="min-w-0 space-y-4 border-t p-4">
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
              </div>
            </details>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed px-5 py-12 text-center text-sm text-muted-foreground">아직 완료된 강의가 없습니다.</p>
      )}
    </main>
  );
}
