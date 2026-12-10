import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { loadPlanner } from "@/lib/webinar-messages/server";
import { WebinarMessagePlanner } from "@/components/course-operations/webinar-message-planner";

export default async function WebinarMessagesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const access = await authorizeFreeStudents(courseId).catch(error => {
    if (error instanceof FreeStudentsError && error.status === 401) redirect("/login");
    if (error instanceof FreeStudentsError && [403,404].includes(error.status)) notFound();
    throw error;
  });
  const { state } = await loadPlanner(access);
  return <main className="mx-auto max-w-7xl space-y-5 px-5 py-8 lg:px-8">
    <Link className="text-sm underline underline-offset-4" href={`/services/course-operations/${courseId}/free-students`}>무료수강생 명단</Link>
    <h1 className="text-2xl font-semibold">{state.course.name} 웨비나 문자/알림톡</h1>
    <WebinarMessagePlanner initial={state}/>
  </main>;
}
