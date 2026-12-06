import { courseTeachingLink, type CalendarCourseDetails } from "@/lib/course-operations/quick-links";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    const { data: course, error } = await createAdminClient().from("courses")
      .select("landing_page_link,free_kakao_room_1_link,free_kakao_room_2_link,course_canva_link,custom_links,course_free_students(applicant_count)")
      .eq("workspace_id", membership.workspace_id).eq("id", courseId).maybeSingle()
      .overrideTypes<{
        landing_page_link: string; free_kakao_room_1_link: string; free_kakao_room_2_link: string;
        course_canva_link: string; custom_links: unknown; course_free_students: { applicant_count: number } | null;
      } | null, { merge: false }>();
    if (error) throw new Error("강의 일정 정보를 불러오지 못했습니다.");
    if (!course) throw new Error("NOT_FOUND");
    const temporary = isTemporaryFreeChatUrl(course.free_kakao_room_1_link);
    const details: CalendarCourseDetails = {
      applicantCount: course.course_free_students?.applicant_count ?? null,
      links: [
        { label: temporary ? "무료 단톡방 1 (임시)" : "무료 단톡방 1", url: course.free_kakao_room_1_link || "" },
        ...(!temporary && course.free_kakao_room_2_link?.trim() ? [{ label: "무료 단톡방 2", url: course.free_kakao_room_2_link }] : []),
        { label: "교안", url: courseTeachingLink(course) },
        { label: "랜딩페이지", url: course.landing_page_link || "" },
      ],
    };
    return Response.json(details, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return courseOperationsApiError(error); }
}
