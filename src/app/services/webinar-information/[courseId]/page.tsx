import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { notFound, redirect } from "next/navigation";

import { WebinarInformationEditor } from "@/components/webinar-information/webinar-information-editor";
import { StreamImageCard } from "@/components/webinar-information/stream-image-card";
import { COURSE_BANNER_BUCKET } from "@/lib/course-operations/banner";
import { STREAM_IMAGE_NAME } from "@/lib/webinar-information/stream-image";
import { formatCourseDetailHeading } from "@/lib/course-operations/course-detail-heading";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_WEBINAR_COMMAND_DECK_URL } from "@/lib/webinar-information/model";

export default async function WebinarInformationPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);

  const [courseResult, videosResult, streamImage] = await Promise.all([
    supabase
      .from("courses")
      .select("id,name,instructor_name,cohort,free_webinar_at,course_canva_link,webinar_opening_video_url,webinar_youtube_title,webinar_youtube_description,webinar_command_deck_url,webinar_banner_storage_url,webinar_youtube_live_url")
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .maybeSingle(),
    supabase
      .from("course_live_videos")
      .select("name,video_url,note")
      .eq("course_id", courseId)
      .order("sort_order")
      .order("created_at"),
    supabase.storage.from(COURSE_BANNER_BUCKET).list(`${membership.workspace_id}/${courseId}`, { search: STREAM_IMAGE_NAME, limit: 1 }),
  ]);

  if (courseResult.error) {
    throw new Error(`웨비나 정보 조회 실패: ${courseResult.error.code}`);
  }
  if (!courseResult.data) notFound();
  if (videosResult.error) {
    throw new Error(`기존 라이브 영상 조회 실패: ${videosResult.error.code}`);
  }

  const course = courseResult.data;
  const savedImage = streamImage.data?.find(image => image.name === STREAM_IMAGE_NAME);
  const seenVideoUrls = new Set<string>();
  const liveVideos = (videosResult.data ?? []).flatMap((video) => {
    const videoUrl = video.video_url.trim();
    if (!videoUrl || seenVideoUrls.has(videoUrl)) return [];
    seenVideoUrls.add(videoUrl);
    return [{ name: video.name, videoUrl, note: video.note }];
  });

  return (
    <main className="min-h-screen bg-slate-50/70">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center gap-3 px-5 lg:px-8">
          <h1 className="font-semibold">웨비나 정보</h1>
          <span className="hidden max-w-[55%] truncate text-sm text-muted-foreground md:block">
            {formatCourseDetailHeading({
              cohort: course.cohort,
              instructorName: course.instructor_name,
              courseName: course.name,
              webinarAt: course.free_webinar_at,
            })}
          </span>
          <CourseHeaderActions courseId={course.id} className="ml-auto" />
        </div>
      </header>
      <div className="px-5 py-8 lg:px-8">
        <WebinarInformationEditor
          courseId={course.id}
          webinarDay={course.free_webinar_at ? toKoreaDate(course.free_webinar_at) : ""}
          courseName={course.name}
          instructorName={course.instructor_name}
          cohort={course.cohort ?? ""}
          initialInformation={{
            courseMaterialsLink: course.course_canva_link,
            openingVideoUrl: course.webinar_opening_video_url,
            youtubeTitle: course.webinar_youtube_title,
            youtubeDescription: course.webinar_youtube_description || course.name,
            commandDeckUrl: course.webinar_command_deck_url || DEFAULT_WEBINAR_COMMAND_DECK_URL,
            bannerStorageUrl: course.webinar_banner_storage_url,
            youtubeLiveUrl: course.webinar_youtube_live_url,
          }}
          liveVideos={liveVideos}
        />
        <StreamImageCard key={course.id} courseId={course.id}
          initialVersion={savedImage ? savedImage.updated_at || "stored" : undefined}
          loadFailed={Boolean(streamImage.error)} />
      </div>
    </main>
  );
}
