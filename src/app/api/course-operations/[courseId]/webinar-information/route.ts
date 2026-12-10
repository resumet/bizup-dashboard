import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import {
  courseOperationsApiError,
  requireCourseOperationsMembership,
  requireCourseOperationsUser,
} from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { parseWebinarInformation } from "@/lib/webinar-information/model";
import { expirePublicSalesPage } from "@/lib/post-sales/public-cache";
import { syncCourseYoutubeSlot } from "@/lib/short-links/course-youtube-sync";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const supabase = await createClient();
  try {
    const user = await requireCourseOperationsUser(supabase);
    const [{ courseId }, membership, body] = await Promise.all([
      params,
      requireCourseOperationsMembership(user.id),
      request.json(),
    ]);
    const information = parseWebinarInformation(body);
    const admin = createAdminClient();
    const { data: course, error: courseError } = await admin
      .from("courses")
      .select("id,name")
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .maybeSingle();
    if (courseError) throw new Error(`강의 조회 실패: ${courseError.code}`);
    if (!course) throw new Error("NOT_FOUND");

    const writesLiveLink = typeof body === "object" && body !== null && "youtubeLiveUrl" in body;
    const { data: savedCourse, error } = await admin
      .from("courses")
      .update({
        course_canva_link: information.courseMaterialsLink,
        webinar_opening_video_url: information.openingVideoUrl,
        webinar_youtube_title: information.youtubeTitle,
        webinar_youtube_description: information.youtubeDescription,
        webinar_command_deck_url: information.commandDeckUrl,
        webinar_banner_storage_url: information.bannerStorageUrl,
        ...(writesLiveLink ? { webinar_youtube_live_url: information.youtubeLiveUrl, free_chat_youtube_sync_pending: true } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .select("course_viewing_link,free_gift_link,free_kakao_room_1_short_link,free_chat_youtube_sync_pending").single();
    if (error) throw new Error(`웨비나 정보 저장 실패: ${error.code}`);
    if (writesLiveLink) expirePublicSalesPage(savedCourse.free_gift_link);

    await admin.from("audit_logs").insert({
      workspace_id: membership.workspace_id,
      actor_id: user.id,
      event_type: "course_operations.webinar_information_saved",
      entity_type: "course",
      entity_id: courseId,
      metadata: { name: course.name },
    });
    invalidateCourseOperationsList();
    const youtubeSyncWarning = await syncCourseYoutubeSlot(admin, membership.workspace_id, courseId, savedCourse);
    return Response.json({ information: { ...information, youtubeLiveUrl: savedCourse.course_viewing_link }, youtubeSyncWarning });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
