import { notFound, redirect } from "next/navigation";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { CourseInformationEditor } from "@/components/course-operations/course-information-editor";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { toKoreaDate } from "@/lib/course-operations/schedule";

export default async function CourseInformationPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) redirect("/login");
  const member = await requireCourseOperationsMembership(user.id);
  const { data: course, error } = await db.from("courses")
    .select("id,name,starts_at,paid_course_sessions,paid_course_gifts,paid_course_gift_folder_link,course_info_revision,course_options(id,name,list_price,sale_price,group_chat_link,entry_code,sort_order)")
    .eq("id", courseId).eq("workspace_id", member.workspace_id).order("sort_order", { referencedTable: "course_options" }).maybeSingle();
  if (error) throw new Error("강의 정보를 불러오지 못했습니다.");
  if (!course) notFound();
  return <main className="mx-auto max-w-7xl space-y-6 px-5 py-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{course.name} · 강의 정보 받기</h1>
      <CourseHeaderActions courseId={courseId} />
    </header>
    <CourseInformationEditor key={courseId} courseId={courseId} startDate={toKoreaDate(course.starts_at)} initialRevision={course.course_info_revision}
      initialSessions={course.paid_course_sessions} initialGifts={course.paid_course_gifts}
      initialGiftFolder={course.paid_course_gift_folder_link}
      initialOptions={course.course_options.map(row => ({ id: row.id, name: row.name, listPrice: String(row.list_price),
        salePrice: String(row.sale_price), groupChatLink: row.group_chat_link, entryCode: row.entry_code }))} />
  </main>;
}
