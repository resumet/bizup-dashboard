import { notFound, redirect } from "next/navigation";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { ChatRoomInfoEditor } from "@/components/course-operations/chat-room-info-editor";
import { createAdminClient } from "@/lib/supabase/admin";
import { chatRoomInfoFromCourse } from "@/lib/course-operations/chat-room-info";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import { openableQuickLink } from "@/lib/course-operations/quick-links";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function ChatRoomInfoPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) redirect("/login");
  const member = await requireCourseOperationsMembership(user.id);
  const { data: course, error } = await
    db.from("courses")
      .select("id,name,instructor_name,free_webinar_at,landing_page_qr_link,landing_page_link,free_kakao_room_1_link,pre_question_form_link,pre_question_responses_link,chat_room_highlights,pre_question_form_introduction,chat_room_notice_override")
      .eq("id", courseId).eq("workspace_id", member.workspace_id).maybeSingle();
  if (error) throw new Error("단톡방 정보를 불러오지 못했습니다.");
  if (!course) notFound();
  const { data: survey, error: surveyError } = await createAdminClient().from("course_chat_surveys")
    .select("token,title,accepting,revision,previous_form,previous_sheet,form_short_url,answers_short_url").eq("course_id", course.id).maybeSingle();
  if (surveyError) throw new Error("사전질문 설정을 불러오지 못했습니다.");

  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{course.name} · 단톡방 정보 생성하기</h1>
      <CourseHeaderActions courseId={course.id} />
    </header>
    <ChatRoomInfoEditor key={course.id} courseId={course.id} courseName={course.name} instructorName={course.instructor_name} webinarAt={course.free_webinar_at}
      registrationUrl={openableQuickLink(course.landing_page_qr_link) || openableQuickLink(course.landing_page_link)}
      chatUrl={isTemporaryFreeChatUrl(course.free_kakao_room_1_link) ? "" : openableQuickLink(course.free_kakao_room_1_link)}
      initial={chatRoomInfoFromCourse(course)} initialSurvey={survey} />
  </main>;
}
