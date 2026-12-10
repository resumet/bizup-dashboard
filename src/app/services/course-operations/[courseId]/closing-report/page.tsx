import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { ClosingReportContent } from "@/components/course-operations/closing-report-content";
import { loadCourseClosingReport } from "@/lib/course-operations/closing-report-server";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";

export default async function ClosingReportPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const { admin, course, user } = await authorizeFreeStudents(courseId).catch(error => {
    if (error instanceof FreeStudentsError) {
      if (error.status === 401) redirect("/login");
      if ([400, 403, 404].includes(error.status)) notFound();
    }
    throw error;
  });
  const report = await loadCourseClosingReport(admin, course, user.id);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{course.name} · 종료 보고서</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/services/reports/results" prefetch={false}>
              <List aria-hidden="true" />
              전체 결과 보고서
            </Link>
          </Button>
          <CourseHeaderActions courseId={course.id} />
        </div>
      </header>
      <ClosingReportContent courseId={course.id} webinarAt={course.free_webinar_at} report={report} />
    </main>
  );
}
