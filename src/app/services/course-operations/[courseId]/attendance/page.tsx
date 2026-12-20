import { notFound, redirect } from "next/navigation";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { courseTitle } from "@/lib/course-attendance/public";
import { AttendanceManager } from "@/components/course-operations/attendance-manager";

export default async function AttendancePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const { course } = await authorizeFreeStudents(courseId).catch(error => {
    if (error instanceof FreeStudentsError && error.status === 401) redirect("/login");
    if (error instanceof FreeStudentsError && error.status < 500) notFound();
    throw error;
  });
  return <main className="mx-auto max-w-[1500px] space-y-6 px-4 py-7 lg:px-8">
    <h1 className="text-2xl font-semibold">{courseTitle(course)} 강의 출석부</h1>
    <AttendanceManager key={courseId} courseId={courseId} />
  </main>;
}
