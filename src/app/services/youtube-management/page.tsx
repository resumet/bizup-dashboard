import { redirect } from "next/navigation";

import { YoutubeCourseList } from "@/components/youtube-management/course-list";
import { requireCourseDocumentMember } from "@/lib/course-documents/server";
import { loadChannelSuggestions } from "@/lib/youtube-management/server";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { courseAppearanceChannels } from "@/lib/youtube-management/course-list";

export default async function YoutubeManagementPage() {
  const { admin, membership } = await requireCourseDocumentMember().catch((error) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") redirect("/login");
    throw error;
  });
  const [{ data, error }, channelSuggestions] = await Promise.all([
    admin
      .from("courses")
      .select("id,name,instructor_name,cohort,status,free_webinar_at,course_youtube_appearances(id,revision,channel_name,channel_url,request_status,note,video_url),course_youtube_settings(appearance_not_required)")
      .eq("workspace_id", membership.workspace_id)
      .order("created_at", { ascending: false }),
    loadChannelSuggestions(admin, membership.workspace_id),
  ]);
  if (error) throw new Error(`강의 목록을 불러오지 못했습니다: ${error.code}`);

  return (
    <YoutubeCourseList
      courses={sortByNearestWebinar(data ?? []).map((course) => {
        const appearances = course.course_youtube_appearances ?? [];
        const settings = course.course_youtube_settings as unknown as { appearance_not_required: boolean } | { appearance_not_required: boolean }[] | null;
        const appearanceNotRequired = (Array.isArray(settings) ? settings[0] : settings)?.appearance_not_required === true;
        return {
          ...course,
          appearanceNotRequired,
          appearanceChannels: courseAppearanceChannels(channelSuggestions, appearances),
        };
      })}
    />
  );
}
