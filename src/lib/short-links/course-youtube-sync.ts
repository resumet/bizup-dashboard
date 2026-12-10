import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { setFreeChatYoutubeSlot, ShortLinkError } from "./client";

type CourseYoutubeState = {
  course_viewing_link: string;
  free_kakao_room_1_short_link: string;
  free_chat_youtube_sync_pending: boolean;
};

const stateColumns = "course_viewing_link,free_kakao_room_1_short_link,free_chat_youtube_sync_pending";
const retryMessage = "다시 저장하면 BIZUP.im 동기화를 재시도합니다.";

export async function syncCourseYoutubeSlot(
  admin: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  courseId: string,
  course: CourseYoutubeState,
  updateSlot = setFreeChatYoutubeSlot,
): Promise<string | undefined> {
  if (!course.free_chat_youtube_sync_pending) return;

  const markPending = (pending: boolean) => admin.from("courses")
    .update({ free_chat_youtube_sync_pending: pending })
    .eq("workspace_id", workspaceId).eq("id", courseId);

  let current = course;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await updateSlot(courseId, current.course_viewing_link.trim() || null);
      if (result === "not-issued" && current.free_kakao_room_1_short_link) {
        return "강의에 저장했습니다. BIZUP.im에서 무료단톡방1 짧은 주소를 찾을 수 없습니다. 무료단톡방1 짧은 주소를 다시 발급해 주세요.";
      }

      let finish = markPending(false).eq("course_viewing_link", current.course_viewing_link);
      // Issuance may have completed while the provider was returning a missing link.
      if (result === "not-issued") finish = finish.eq("free_kakao_room_1_short_link", "");
      const completed = await finish.select("id").maybeSingle();
      if (completed.error) throw completed.error;
      if (completed.data) return;

      // A delayed provider write can land after a newer save already cleared its pending flag.
      const latest = await markPending(true).select(stateColumns).maybeSingle();
      if (latest.error) throw latest.error;
      if (!latest.data) return;
      current = latest.data;
    }
  } catch (error) {
    // The provider may have accepted a request even if we did not receive its response.
    await markPending(true).eq("free_chat_youtube_sync_pending", false).then(undefined, () => undefined);
    const reason = error instanceof ShortLinkError ? error.message : "BIZUP.im 동기화를 확인하지 못했습니다.";
    return `강의에 저장했습니다. ${reason} ${retryMessage}`;
  }
  return `강의에 저장했습니다. 동기화 중 유튜브 라이브 주소가 다시 변경됐습니다. ${retryMessage}`;
}
