import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Both the start request and the workflow register the same run. A retried request
// or a lost HTTP response cannot replace the run that owns this course and day.
export async function registerViewerRun(courseId: string, day: string, startedAt: string, runId: string, scheduledStartAt?: string) {
  const table = createAdminClient().from("webinar_viewer_recordings");
  const { error } = await table.upsert({ course_id: courseId, webinar_day: day, started_at: startedAt, run_id: runId, recording_status: "waiting", scheduled_start_at: scheduledStartAt },
    { onConflict: "course_id,webinar_day", ignoreDuplicates: true });
  if (error) throw new Error("시청자 기록 시작 정보를 저장하지 못했습니다.");
  const { data, error: readError } = await table.select("run_id,started_at,scheduled_start_at")
    .eq("course_id", courseId).eq("webinar_day", day).single();
  if (readError) throw new Error("시청자 기록 시작 정보를 불러오지 못했습니다.");
  return data;
}
