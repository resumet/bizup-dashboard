import { start } from "workflow/api";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { youtubeId } from "@/lib/post-sales/model";
import { createClient } from "@/lib/supabase/server";
import { registerViewerRun } from "@/lib/webinar-information/recording-server";
import { viewerSlots } from "@/lib/webinar-information/viewers";
import { webinarViewerWorkflow } from "@/workflows/webinar-viewers";

export async function POST(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const db = await createClient();
    const user = await requireCourseOperationsUser(db);
    const membership = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    const { data: course, error } = await db.from("courses").select("free_webinar_at,webinar_youtube_live_url")
      .eq("id", courseId).eq("workspace_id", membership.workspace_id).maybeSingle();
    if (error) throw new Error("웨비나 정보를 조회하지 못했습니다.");
    if (!course) throw new Error("NOT_FOUND");
    const day = course.free_webinar_at && toKoreaDate(course.free_webinar_at);
    if (!day) throw new Error("강의 상세에서 웨비나 날짜를 먼저 저장해 주세요.");
    const existing = await db.from("webinar_viewer_recordings").select("started_at").eq("course_id", courseId).eq("webinar_day", day).maybeSingle();
    if (existing.error) throw new Error("시청자 기록 시작 정보를 조회하지 못했습니다.");
    if (existing.data) return Response.json({ startedAt: existing.data.started_at });
    if (!youtubeId(course.webinar_youtube_live_url)) throw new Error("유튜브 라이브 영상 주소를 먼저 저장해 주세요.");
    if (!process.env.YOUTUBE_API_KEY) throw new Error("서버에 YouTube API 키를 설정해 주세요.");
    const now = new Date();
    if (now.getTime() >= viewerSlots(day).at(-1)!.at + 60_000) throw new Error("이 웨비나의 측정 시간이 지났습니다.");
    const startedAt = now.toISOString();
    const run = await start(webinarViewerWorkflow, [courseId, day, startedAt]);
    const record = await registerViewerRun(courseId, day, startedAt, run.runId);
    return Response.json({ startedAt: record.started_at });
  } catch (error) { return courseOperationsApiError(error); }
}
