import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCreativeSource } from "./source";
import { courseCreativePeriod, filterCreativeRowsByNickname, type CreativeCourse, type CreativeData, type CreativeRow } from "./model";

export async function loadCreativeCourse(workspaceId: string, courseId: string): Promise<CreativeCourse> {
  const { data, error } = await createAdminClient().from("courses").select("id,name,instructor_nickname,free_webinar_at,ad_performance_dashboards(start_date,end_date,service_scope)")
    .eq("workspace_id", workspaceId).eq("id", courseId).maybeSingle();
  if (error || !data) throw new Error("선택한 강의 정보를 불러오지 못했습니다.");
  const dashboards = data.ad_performance_dashboards;
  const dashboard = (Array.isArray(dashboards) ? dashboards : [dashboards]).find(item => item?.service_scope === "bizup");
  return { id: data.id, name: data.name, instructor_nickname: data.instructor_nickname,
    period: dashboard ? courseCreativePeriod(dashboard.start_date, dashboard.end_date, data.free_webinar_at) : undefined };
}

export async function loadCreativeData(workspaceId: string, course?: CreativeCourse): Promise<CreativeData> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("ad_creative_sources").select("spreadsheet_url,rows,webinar_name,updated_at").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new Error("소재성과 설정을 불러오지 못했습니다.");
  if (!data) return { url: "", updatedAt: "", rows: [], webinarName: "", course };
  // Upgrade legacy-only snapshots on first read, including already-saved course data.
  let rows = data.rows as CreativeRow[];
  if (!rows.some(row => "sourceVersion" in row)) {
    const source = await loadCreativeSource(data.spreadsheet_url, data.webinar_name ?? "");
    rows = source.rows;
    const updatedAt = new Date().toISOString();
    const saved = await admin.from("ad_creative_sources").update({ rows, updated_at: updatedAt })
      .eq("workspace_id", workspaceId).eq("updated_at", data.updated_at).select("updated_at").maybeSingle();
    if (saved.error) throw new Error("최신 소재성과를 저장하지 못했습니다.");
    if (!saved.data) return loadCreativeData(workspaceId, course);
    data.updated_at = saved.data.updated_at;
  }
  return { url: data.spreadsheet_url, updatedAt: data.updated_at, rows: course ? filterCreativeRowsByNickname(rows, course.instructor_nickname, course.period) : rows, webinarName: data.webinar_name ?? "", course };
}
