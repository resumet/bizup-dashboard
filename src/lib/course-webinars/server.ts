import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { emptyWebinarMetrics, type WebinarCourse, type WebinarRecord } from "./metrics";
import { loadWebinarPayments } from "./paid-roster";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { viewerStartAt } from "@/lib/webinar-information/viewers";
import type { WebinarMetrics } from "./metrics";

export async function loadWebinarSourceMetrics(client: Awaited<ReturnType<typeof webinarClient>>, courseId: string) {
  const [course, dashboard] = await Promise.all([
    client.from("courses").select("free_webinar_at").eq("id", courseId).single(),
    client.from("ad_performance_dashboards").select("id,total_budget").eq("course_id", courseId).eq("service_scope", "bizup").maybeSingle(),
  ]);
  checkWebinarError(course.error);
  checkWebinarError(dashboard.error);
  const webinarAt = course.data?.free_webinar_at;
  const [chat, values] = await Promise.all([
    dashboard.data && client.from("ad_performance_dashboard_metrics").select("chat_room_members")
      .eq("dashboard_id", dashboard.data.id).not("chat_room_members", "is", null).order("metric_date", { ascending: false }).limit(1).maybeSingle(),
    loadWebinarViewerMetrics(client, courseId, webinarAt),
  ]);
  checkWebinarError(chat?.error ?? null);
  if (chat?.data) values.group_chat_count = Number(chat.data.chat_room_members);
  if (dashboard.data?.total_budget != null) values.ad_spend = Number(dashboard.data.total_budget);
  return values;
}

export async function loadWebinarViewerMetrics(
  client: Awaited<ReturnType<typeof webinarClient>>,
  courseId: string,
  webinarAt?: string | null,
): Promise<Partial<WebinarMetrics>> {
  const values: Partial<WebinarMetrics> = {};
  if (!webinarAt) return values;
  const day = toKoreaDate(webinarAt);
  const { data: run, error } = await client.from("webinar_viewer_recordings")
    .select("scheduled_start_at,peak_viewers,peak_measured_at,live_ended_at")
    .eq("course_id", courseId).eq("webinar_day", day).maybeSingle();
  checkWebinarError(error);
  if (!run) return values;
  const start = run.scheduled_start_at ?? viewerStartAt(day, webinarAt, "course");
  const measured = () => client.from("webinar_viewer_samples").select("viewers").eq("course_id", courseId)
    .eq("webinar_day", day).eq("status", "measured").not("viewers", "is", null);
  const [first, last] = await Promise.all([
    measured().eq("scheduled_at", start).maybeSingle(),
    run.live_ended_at ? measured().lte("measured_at", run.live_ended_at).order("measured_at", { ascending: false }).limit(1).maybeSingle() : null,
  ]);
  checkWebinarError(first.error);
  checkWebinarError(last?.error ?? null);
  if (first.data) values.live_start_count = Number(first.data.viewers);
  if (last?.data) values.live_end_count = Number(last.data.viewers);
  if (run.peak_viewers != null) values.live_peak_count = Number(run.peak_viewers);
  if (run.peak_measured_at) {
    const minutes = Math.max(0, Math.round((Date.parse(run.peak_measured_at) - Date.parse(start)) / 60000));
    values.hours_to_peak = Math.round(minutes / 60 * 100) / 100;
  }
  return values;
}

export class WebinarError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export async function webinarClient() {
  const client = await createClient();
  if (!await getAuthenticatedUser(client)) throw new WebinarError("로그인이 필요합니다.", 401);
  return client;
}
export function checkWebinarError(error: { code?: string } | null) {
  if (!error) return;
  if (["42P01", "PGRST200", "PGRST202", "PGRST205"].includes(error.code ?? "")) throw new WebinarError("라이브 웨비나 저장 기능을 준비 중입니다. 관리자에게 DB 업데이트를 요청해 주세요.", 503);
  if (error.code === "PT409") throw new WebinarError("다른 변경이 있습니다. 입력값을 확인하고 새로 불러온 뒤 다시 저장해 주세요.", 409);
  if (error.code === "PT404") throw new WebinarError("강의를 찾을 수 없거나 접근 권한이 없습니다.", 404);
  if (error.code === "PT400" || error.code === "23514") throw new WebinarError("최대 인원과 입력 값의 범위를 확인해 주세요.");
  throw new WebinarError("웨비나 정보를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.", 500);
}
export function webinarErrorResponse(error: unknown) {
  return Response.json({ error: error instanceof WebinarError ? error.message : "웨비나 정보를 처리하지 못했습니다." }, { status: error instanceof WebinarError ? error.status : 500, headers: { "Cache-Control": "no-store" } });
}
export async function authorizedWebinarCourse(courseId: string) {
  const client = await webinarClient();
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(courseId)) throw new WebinarError("강의 ID가 올바르지 않습니다.");
  const { data, error } = await client.from("courses").select("id").eq("id", courseId).maybeSingle();
  checkWebinarError(error);
  if (!data) throw new WebinarError("강의를 찾을 수 없거나 접근 권한이 없습니다.", 404);
  return client;
}
export async function listWebinarCourses(client: Awaited<ReturnType<typeof webinarClient>>) {
  const items: WebinarCourse[] = [];
  // PostgREST caps each response; traverse every page so courses without metrics also remain visible.
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from("courses")
      .select("id,name,instructor_name,free_webinar_at,course_webinar_metrics(*)")
      .order("free_webinar_at", { ascending: false }).order("id")
      .range(offset, offset + 499);
    checkWebinarError(error);
    for (const row of data ?? []) {
      const metric = row.course_webinar_metrics as unknown as WebinarRecord | WebinarRecord[] | null;
      items.push({ id: row.id, name: row.name, instructor_name: row.instructor_name, free_webinar_at: row.free_webinar_at, metrics: Array.isArray(metric) ? metric[0] ?? null : metric });
    }
    if (!data || data.length < 500) break;
  }
  const payments = await loadWebinarPayments(client, items.map((item) => item.id));
  return sortByNearestWebinar(items.map((item) => ({ ...item, metrics: {
    ...emptyWebinarMetrics(), course_id: item.id, version: 0, updated_at: "", ...item.metrics, ...payments.get(item.id),
  } })));
}

export async function loadWebinarRecord(client: Awaited<ReturnType<typeof webinarClient>>, courseId: string): Promise<WebinarRecord> {
  const [result, payments] = await Promise.all([
    client.from("course_webinar_metrics").select("*").eq("course_id", courseId).maybeSingle(),
    loadWebinarPayments(client, [courseId]),
  ]);
  checkWebinarError(result.error);
  return { ...emptyWebinarMetrics(), course_id: courseId, version: 0, updated_at: "", ...result.data, ...payments.get(courseId) };
}
