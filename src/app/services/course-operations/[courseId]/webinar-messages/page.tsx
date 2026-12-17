import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { plannerSelection } from "@/lib/webinar-messages/model";
import { loadPlanner } from "@/lib/webinar-messages/server";
import { warmupFields } from "@/lib/webinar-messages/warmups";
import { WebinarMessagePlanner } from "@/components/course-operations/webinar-message-planner";

export default async function WebinarMessagesPage({ params, searchParams }: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Parameters<typeof plannerSelection>[0]>;
}) {
  const { courseId } = await params;
  const access = await authorizeFreeStudents(courseId).catch(error => {
    if (error instanceof FreeStudentsError && error.status === 401) redirect("/login");
    if (error instanceof FreeStudentsError && [403,404].includes(error.status)) notFound();
    throw error;
  });
  const [{ state }, warmups] = await Promise.all([
    loadPlanner(access),
    access.admin.from("webinar_chat_warmups").select(warmupFields).eq("course_id", courseId),
  ]);
  if (warmups.error) throw new FreeStudentsError("예열 메시지를 불러오지 못했습니다.", 500);
  const selection = plannerSelection(await searchParams);
  return <main className="mx-auto max-w-7xl space-y-5 px-5 py-8 lg:px-8">
    <Link className="text-sm underline underline-offset-4" href={`/services/course-operations/${courseId}/free-students`}>무료수강생 명단</Link>
    <h1 className="text-2xl font-semibold">{state.course.name} 웨비나 문자/알림톡</h1>
    <WebinarMessagePlanner key={[courseId,selection.slotId,selection.channel,selection.warmupDay].join(":")} initialSelection={selection} initial={state} warmups={warmups.data}/>
  </main>;
}
