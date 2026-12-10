import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CourseRosterShareDialog } from "@/components/course-operations/course-roster-share-dialog";
import { FieldMcnRoster } from "@/components/course-operations/field-mcn-roster";
import { fieldMcnRows } from "@/lib/free-students/field-mcn";
import { authorizeFreeStudents, FreeStudentsError, loadFreeStudents } from "@/lib/free-students/server";

export default async function FieldMcnPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const { admin, course } = await authorizeFreeStudents(courseId).catch(error => {
    if (error instanceof FreeStudentsError && error.status === 401) redirect("/login");
    if (error instanceof FreeStudentsError && [400, 403, 404].includes(error.status)) notFound();
    throw error;
  });
  const snapshot = await loadFreeStudents(admin, courseId);
  return <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 lg:px-8">
    <Link className="text-sm text-muted-foreground underline" href={`/services/course-operations/${courseId}/free-students`}>무료수강생 관리</Link>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{course.name} · 현장속으로 신청자</h1>
      <CourseRosterShareDialog courseId={courseId} fieldMcn />
    </div>
    <FieldMcnRoster rows={fieldMcnRows(snapshot?.rows ?? [], false)} />
  </main>;
}
