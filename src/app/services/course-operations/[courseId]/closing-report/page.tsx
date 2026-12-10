import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { topPaidApplicationDays } from "@/lib/course-operations/closing-report";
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
  const days = roster?.rows.length
    ? topPaidApplicationDays(roster.rows, await loadPaidRosterSnapshot(admin, course.id, user.id))
    : [];

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{course.name} · 종료 보고서</h1>
        <CourseHeaderActions courseId={course.id} />
      </header>
      <section aria-labelledby="top-application-days" className="space-y-4 rounded-xl border bg-card p-5">
        <h2 id="top-application-days" className="text-lg font-semibold">유료 결제자의 무료강의 신청일 상위 3일</h2>
        {days.length > 0 ? (
          <Table aria-labelledby="top-application-days">
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="w-16">순위</TableHead>
                <TableHead scope="col">무료강의 신청일 (한국 시간)</TableHead>
                <TableHead scope="col" className="text-right">유료 결제자 수</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {days.map(({ day, count }, index) => (
                <TableRow key={day}>
                  <TableCell>{index + 1}위</TableCell>
                  <TableCell><time dateTime={day}>{day}</time></TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{count.toLocaleString("ko-KR")}명</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : roster?.rows.length ? (
          <p className="text-sm text-muted-foreground">무료 신청 명단에서 신청일을 확인할 수 있는 유료 결제자가 없습니다.</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            저장된 무료 신청 명단이 없습니다.{" "}
            <Link className="underline underline-offset-4" href={`/services/course-operations/${course.id}/free-students`}>무료수강생 관리</Link>
          </p>
        )}
        {days.length > 0 && (
          <p className="text-xs text-muted-foreground">중복 신청은 명단에 기록된 최초 신청일에 한 명으로 집계합니다. 인원이 같으면 이른 날짜부터 표시합니다.</p>
        )}
      </section>
    </main>
  );
}
