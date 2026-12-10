import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { BackLink } from "@/components/layout/back-link";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { courseDetailPath } from "@/lib/course-operations/course-menu";
import { loadResultReportCourses } from "@/lib/course-operations/result-report-index-server";
import { formatWebinarDate } from "@/lib/course-operations/webinar-proximity";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createClient } from "@/lib/supabase/server";

export default async function ResultReportsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const courses = await loadResultReportCourses(await createClient(), user.id);
  if (!courses) notFound();

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-8 lg:px-8">
      <header className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <BackLink href="/services/reports" aria-label="보고서로 돌아가기" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">결과 보고서</h1>
      </header>
      {courses.length ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table aria-label="완료된 강의 결과 보고서">
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="pl-4">강의명</TableHead>
                <TableHead scope="col">강사명</TableHead>
                <TableHead scope="col">기수</TableHead>
                <TableHead scope="col" className="pr-4">무료 웨비나 날짜</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {courses.map(course => (
                <TableRow key={course.id}>
                  <TableCell className="min-w-32 whitespace-normal pl-4 font-medium">
                    <Link
                      href={`${courseDetailPath(course.id)}/closing-report`}
                      prefetch={false}
                      className="text-primary underline underline-offset-4"
                    >
                      {course.name}
                    </Link>
                  </TableCell>
                  <TableCell>{course.instructor_name || "—"}</TableCell>
                  <TableCell>{formatDashboardCohort(course.cohort)}</TableCell>
                  <TableCell className="pr-4">{formatWebinarDate(course.free_webinar_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed px-5 py-12 text-center text-sm text-muted-foreground">
          아직 완료된 강의가 없습니다.
        </p>
      )}
    </main>
  );
}
