import { getWorkflowMetadata, sleep } from "workflow";
import { createAdminClient } from "@/lib/supabase/admin";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { youtubeId } from "@/lib/post-sales/model";
import { registerViewerRun } from "@/lib/webinar-information/recording-server";
import { SAMPLE_WINDOW_MS, liveReading, nextViewerSlot, viewerSchedule, type ViewerSample } from "@/lib/webinar-information/viewers";
import { youtube } from "@/lib/youtube-analyzer/api";

async function claim(courseId: string, day: string, startedAt: string, runId: string, previousRunId?: string | null, scheduledStartAt?: string) {
  "use step";
  if (previousRunId) {
    const { error } = await createAdminClient().from("webinar_viewer_recordings")
      .update({ run_id: runId, recording_status: "waiting" }).eq("course_id", courseId)
      .eq("webinar_day", day).eq("recording_status", "legacy").eq("run_id", previousRunId);
    if (error) throw new Error("기존 기록을 이어받지 못했습니다.");
  }
  return (await registerViewerRun(courseId, day, startedAt, runId, scheduledStartAt)).run_id === runId;
}

async function measure(courseId: string, day: string, at: number, runId: string) {
  "use step";
  const admin = createAdminClient();
  const recording = () => admin.from("webinar_viewer_recordings");
  const { data: course, error } = await admin.from("courses").select("free_webinar_at,webinar_youtube_live_url").eq("id", courseId).maybeSingle();
  if (error) throw new Error("강의 조회 실패");
  if (!course) return "stop";
  const update = (values: { recording_status: string; live_ended_at?: string }) =>
    recording().update(values).eq("course_id", courseId).eq("webinar_day", day).eq("run_id", runId);
  if (toKoreaDate(course.free_webinar_at) !== day) {
    if ((await update({ recording_status: "stopped" })).error) throw new Error("기록 중지 상태 저장 실패");
    return "stop";
  }
  if (Date.now() >= at + SAMPLE_WINDOW_MS) return "continue";
  const id = youtubeId(course.webinar_youtube_live_url);
  let reading: ReturnType<typeof liveReading> | Pick<ViewerSample, "status" | "viewers"> = { status: "invalid_link", viewers: null };
  let isLive = false;
  if (id) {
    try {
      const { items } = await youtube("videos", { id, part: "liveStreamingDetails", fields: "items(id,liveStreamingDetails)" });
      const video = items?.find(item => item.id === id);
      isLive = Boolean(video?.liveStreamingDetails?.actualStartTime);
      reading = video ? liveReading(video.liveStreamingDetails) : { status: "unavailable", viewers: null };
    } catch {
      reading = { status: "api_error", viewers: null };
    }
  }
  if (reading.status === "ended") {
    if ((await update({ recording_status: "ended", live_ended_at: reading.endedAt })).error) throw new Error("방송 종료 시각 저장 실패");
    return "stop";
  }
  const measured = Date.now();
  if (measured >= at + SAMPLE_WINDOW_MS) return "continue";
  const result = await admin.from("webinar_viewer_samples").upsert({
    course_id: courseId, webinar_day: day, scheduled_at: new Date(at).toISOString(),
    measured_at: new Date(measured).toISOString(), video_id: id, ...reading,
  }, { onConflict: "course_id,webinar_day,scheduled_at", ignoreDuplicates: true });
  if (result.error) throw new Error("동시 시청자 수 저장 실패");
  if (isLive && (await update({ recording_status: "live" })).error) throw new Error("방송 상태 저장 실패");
  return "continue";
}

export async function webinarViewerWorkflow(courseId: string, day: string, startedAt: string, previousRunId?: string | null, scheduledStartAt?: string) {
  "use workflow";
  const runId = getWorkflowMetadata().workflowRunId;
  if (!await claim(courseId, day, startedAt, runId, previousRunId, scheduledStartAt)) return;
  const schedule = viewerSchedule(day, scheduledStartAt);
  // A start within a scheduled minute can still capture that minute's live count.
  let at = nextViewerSlot(schedule, Math.floor(Date.now() / 60_000) * 60_000);
  while (true) {
    if (Date.now() < at) await sleep(new Date(at));
    if (await measure(courseId, day, at, runId) === "stop") return;
    at = nextViewerSlot(schedule, Math.max(at + schedule.interval, Date.now() - SAMPLE_WINDOW_MS + 1));
  }
}
