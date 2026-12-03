import { getWorkflowMetadata, sleep } from "workflow";
import { createAdminClient } from "@/lib/supabase/admin";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { youtubeId } from "@/lib/post-sales/model";
import { registerViewerRun } from "@/lib/webinar-information/recording-server";
import { SAMPLE_WINDOW_MS, liveReading, viewerSlots, type ViewerSample } from "@/lib/webinar-information/viewers";
import { youtube } from "@/lib/youtube-analyzer/api";

async function claim(courseId: string, day: string, startedAt: string, runId: string) {
  "use step";
  return (await registerViewerRun(courseId, day, startedAt, runId)).run_id === runId;
}

async function measure(courseId: string, day: string, at: number) {
  "use step";
  if (Date.now() >= at + SAMPLE_WINDOW_MS) return;
  const admin = createAdminClient();
  const { data: course, error } = await admin.from("courses").select("free_webinar_at,webinar_youtube_live_url").eq("id", courseId).maybeSingle();
  if (error) throw new Error("강의 조회 실패");
  if (!course || toKoreaDate(course.free_webinar_at) !== day) return;
  const id = youtubeId(course.webinar_youtube_live_url);
  let reading: Pick<ViewerSample, "viewers" | "status"> = { viewers: null, status: "invalid_link" };
  if (id) {
    try {
      const { items } = await youtube("videos", { id, part: "liveStreamingDetails", fields: "items(id,liveStreamingDetails)" });
      const video = items?.find(item => item.id === id);
      reading = video ? liveReading(video.liveStreamingDetails) : { viewers: null, status: "unavailable" };
    } catch {
      reading = { viewers: null, status: "api_error" };
    }
  }
  const measured = Date.now();
  if (measured >= at + SAMPLE_WINDOW_MS) return;
  const result = await admin.from("webinar_viewer_samples").upsert({
    course_id: courseId, webinar_day: day, scheduled_at: new Date(at).toISOString(),
    measured_at: new Date(measured).toISOString(), video_id: id, ...reading,
  }, { onConflict: "course_id,webinar_day,scheduled_at", ignoreDuplicates: true });
  if (result.error) throw new Error("동시 시청자 수 저장 실패");
}

export async function webinarViewerWorkflow(courseId: string, day: string, startedAt: string) {
  "use workflow";
  if (!await claim(courseId, day, startedAt, getWorkflowMetadata().workflowRunId)) return;
  const started = Date.parse(startedAt);
  const outcomes = await Promise.all(viewerSlots(day).map(async ({ label, at }) => {
    if (started >= at + 60_000 || Date.now() >= at + SAMPLE_WINDOW_MS) return;
    if (Date.now() < at) await sleep(new Date(at));
    try { await measure(courseId, day, at); }
    catch { return label; }
  }));
  const failed = outcomes.filter(Boolean);
  if (failed.length) throw new Error(`시청자 기록 저장 실패: ${failed.join(", ")}`);
}
