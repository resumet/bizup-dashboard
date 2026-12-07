import { start } from "workflow/api";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { youtubeId } from "@/lib/post-sales/model";
import { createClient } from "@/lib/supabase/server";
import { registerViewerRun } from "@/lib/webinar-information/recording-server";
import { VIEWER_START_TIMES, viewerStartAt } from "@/lib/webinar-information/viewers";
import { webinarViewerWorkflow } from "@/workflows/webinar-viewers";

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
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
    if (!day || !course.free_webinar_at) throw new Error("강의 상세에서 웨비나 날짜를 먼저 저장해 주세요.");
    const requested = new URL(request.url).searchParams.get("startTime") ?? "course";
    const choice = requested === "course" ? "course" : VIEWER_START_TIMES.find(time => time === requested);
    if (!choice) return Response.json({ message: "웨비나 시작 시각을 다시 선택해 주세요." }, { status: 400 });
    const existing = await db.from("webinar_viewer_recordings").select("started_at,scheduled_start_at").eq("course_id", courseId).eq("webinar_day", day).maybeSingle();
    if (existing.error) throw new Error("시청자 기록 시작 정보를 조회하지 못했습니다.");
    if (existing.data) return Response.json({ startedAt: existing.data.started_at, scheduledStartAt: existing.data.scheduled_start_at });
    if (!youtubeId(course.webinar_youtube_live_url)) throw new Error("유튜브 라이브 영상 주소를 먼저 저장해 주세요.");
    if (!process.env.YOUTUBE_API_KEY) throw new Error("서버에 YouTube API 키를 설정해 주세요.");
    const startedAt = new Date().toISOString();
    const scheduledStartAt = viewerStartAt(day, course.free_webinar_at, choice);
    const run = await start(webinarViewerWorkflow, [courseId, day, startedAt, null, scheduledStartAt]);
    const record = await registerViewerRun(courseId, day, startedAt, run.runId, scheduledStartAt);
    return Response.json({ startedAt: record.started_at, scheduledStartAt: record.scheduled_start_at });
  } catch (error) { return courseOperationsApiError(error); }
}
