import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toKoreaDate } from "@/lib/course-operations/schedule";

export type SalesMarketingMetrics = {
  liveAttendees: number | null;
  adSpend: number | null;
  adLeads: number | null;
  landingLeads: number | null;
  chatMembers: number | null;
};

type Course = { id: string; free_webinar_at: string | null };
type CourseSources = {
  id: string;
  webinar: { group_chat_count: number | null; live_peak_count: number | null } | null;
  recordings: { webinar_day: string; peak_viewers: number | null }[];
};

export async function loadSalesMarketingMetrics(client: SupabaseClient, workspaceId: string, courses: readonly Course[]) {
  const result = new Map<string, SalesMarketingMetrics>();
  for (let offset = 0; offset < courses.length; offset += 75) {
    const batch = courses.slice(offset, offset + 75);
    const ids = batch.map(course => course.id);
    const dayByCourse = new Map(batch.map(course => [course.id, course.free_webinar_at ? toKoreaDate(course.free_webinar_at) : ""]));
    const days = [...new Set(dayByCourse.values())].filter(Boolean);

    const webinarQuery = client.from("courses").select(
      "id,webinar:course_webinar_metrics(group_chat_count,live_peak_count),recordings:webinar_viewer_recordings(webinar_day,peak_viewers)",
    ).eq("workspace_id", workspaceId).in("id", ids);
    if (days.length) webinarQuery.in("recordings.webinar_day", days);
    else webinarQuery.limit(0, { referencedTable: "recordings" });

    const [webinars, summaries, snapshots] = await Promise.all([
      webinarQuery.overrideTypes<CourseSources[], { merge: false }>(),
      client.from("ad_performance_dashboard_summaries").select("course_id,metric_count,spend,ad_leads,paid_landing_leads")
        .eq("workspace_id", workspaceId).eq("service_scope", "bizup").in("course_id", ids),
      client.from("ad_performance_dashboards").select("course_id,latest:ad_performance_dashboard_metrics(chat_room_members)")
        .eq("workspace_id", workspaceId).eq("service_scope", "bizup").in("course_id", ids)
        .not("latest.chat_room_members", "is", null)
        .order("metric_date", { referencedTable: "latest", ascending: false }).limit(1, { referencedTable: "latest" }),
    ]);
    const error = webinars.error ?? summaries.error ?? snapshots.error;
    if (error) throw new Error(`매출 보고서 마케팅 지표 조회 실패: ${error.code}`);

    const adsByCourse = new Map((summaries.data ?? []).map(row => [row.course_id, row]));
    const chatByCourse = new Map((snapshots.data ?? []).map(row => [row.course_id, row.latest[0]?.chat_room_members]));
    for (const { id, webinar, recordings } of webinars.data ?? []) {
      const summary = adsByCourse.get(id);
      // The summary view emits zero totals even for a dashboard with no daily records.
      const ads = summary && Number(summary.metric_count) > 0 ? summary : null;
      const recording = recordings.find(row => row.webinar_day === dayByCourse.get(id));
      result.set(id, {
        liveAttendees: webinar?.live_peak_count ?? recording?.peak_viewers ?? null,
        adSpend: ads ? Number(ads.spend) : null,
        adLeads: ads ? Number(ads.ad_leads) : null,
        landingLeads: ads ? Number(ads.paid_landing_leads) : null,
        chatMembers: webinar?.group_chat_count ?? chatByCourse.get(id) ?? null,
      });
    }
  }
  return result;
}
