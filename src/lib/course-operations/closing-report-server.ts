import "server-only";
import { readAllPerformanceRows } from "@/lib/ad-performance/bulk-server";
import { loadWebinarViewerMetrics } from "@/lib/course-webinars/server";
import { summarizeClosingAds, type ClosingAdRow, type ClosingAudience } from "./closing-report-ads";
import type { DailySpend } from "./closing-report-daily";

import { toKoreaDate } from "./schedule";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPaidRosterSnapshot } from "@/lib/course-orders/server";
import { loadFreeStudents } from "@/lib/free-students/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadChannelSuggestions } from "@/lib/youtube-management/server";
import { summarizeClosingReport } from "./closing-report";
import { loadClosingYoutubeContext } from "./closing-report-channels";
import { loadReportCourses } from "@/lib/reports/courses-server";

async function loadClosingAds(admin: ReturnType<typeof createAdminClient>, course: { id: string; workspace_id: string }) {
  const { data, error } = await admin.from("ad_performance_dashboards").select("id,start_date")
    .eq("workspace_id", course.workspace_id).eq("service_scope", "bizup").eq("course_id", course.id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const rows = await readAllPerformanceRows<ClosingAdRow>((from, to) =>
    admin.from("ad_performance_dashboard_metrics")
      .select("metric_date,google_spend,meta_spend,google_ad_leads,meta_ad_leads,google_impressions,meta_impressions,chat_room_members")
      .eq("dashboard_id", data.id).gte("metric_date", data.start_date).lte("metric_date", toKoreaDate(new Date().toISOString()))
      .order("metric_date").range(from, to));
  return { start: String(data.start_date), rows };
}

async function loadClosingAudience(admin: ReturnType<typeof createAdminClient>, course: { id: string; free_webinar_at?: string | null }) {
  const { data, error } = await admin.from("course_webinar_metrics")
    .select("group_chat_count,live_start_count,live_peak_count,live_end_count")
    .eq("course_id", course.id).maybeSingle<ClosingAudience>();
  if (data && data.live_start_count != null && data.live_peak_count != null && data.live_end_count != null) {
    return { saved: data, failed: false };
  }
  try {
    const measured = await loadWebinarViewerMetrics(admin, course.id, course.free_webinar_at);
    return { saved: data, measured, failed: Boolean(error) };
  } catch {
    return { saved: data, failed: true };
  }
}

export type CourseClosingReportData = ReturnType<typeof summarizeClosingReport> & {
  ads: { start: string; rows: DailySpend[] } | null;
  adsFailed: boolean;
  performance: ReturnType<typeof summarizeClosingAds>;
  audienceFailed: boolean;
  liveDay: string | null;
  hasRoster: boolean;
  channelLoadFailed: boolean;
};

// Both callers obtain the course and its workspace through the viewer's membership before reading roster data.
export async function loadCourseClosingReport(
  admin: ReturnType<typeof createAdminClient>,
  course: { id: string; workspace_id: string; free_webinar_at?: string | null },
  userId: string,
  getCatalog?: () => ReturnType<typeof loadChannelSuggestions>,
): Promise<CourseClosingReportData> {
  const roster = await loadFreeStudents(admin, course.id);
  const applicants = roster?.rows ?? [];
  const webinarDay = course.free_webinar_at && toKoreaDate(course.free_webinar_at);
  const liveDay = webinarDay && webinarDay <= toKoreaDate(new Date().toISOString()) ? webinarDay : null;
  const [payments, youtube, ads, audience] = await Promise.allSettled([
    loadPaidRosterSnapshot(admin, course.id, userId),
    applicants.length ? loadClosingYoutubeContext(admin, course.workspace_id, course.id, applicants, getCatalog?.()) : Promise.resolve(null),
    loadClosingAds(admin, course),
    loadClosingAudience(admin, course),
  ]);
  if (payments.status === "rejected") throw payments.reason;
  if (youtube.status === "rejected") {
    console.error("종료 보고서 유튜브 성과 조회 실패", course.id, youtube.reason instanceof Error ? youtube.reason.message : "조회 오류");
  }
  const adData = ads.status === "fulfilled" ? ads.value : null;
  const viewers = audience.status === "fulfilled" ? audience.value : null;
  return {
    ...summarizeClosingReport(applicants, payments.value, youtube.status === "fulfilled" ? youtube.value : null, adData?.start, liveDay),
    liveDay,
    ads: adData && {
      start: adData.start,
      rows: adData.rows.map(({ metric_date, google_spend, meta_spend }) => ({ metric_date, google_spend, meta_spend })),
    },
    performance: summarizeClosingAds(adData?.rows ?? [], viewers?.saved, viewers?.measured),
    audienceFailed: viewers?.failed ?? true,
    adsFailed: ads.status === "rejected",
    hasRoster: roster !== null,
    channelLoadFailed: youtube.status === "rejected",
  };
}

const MAX_CONCURRENT_COURSES = 3;

export async function loadCompletedCourseReports(supabase: SupabaseClient, userId: string) {
  const courses = await loadReportCourses(supabase, userId, ["completed"]);
  if (!courses?.length) return courses === null ? null : [];

  const admin = createAdminClient();
  let catalog: ReturnType<typeof loadChannelSuggestions> | undefined;
  const getCatalog = () => catalog ??= loadChannelSuggestions(admin, courses[0].workspace_id);
  const slots: Promise<CourseClosingReportData | null>[] = [];
  return courses.map((course, index) => {
    const slot = index % MAX_CONCURRENT_COURSES;
    // Each section can stream as it finishes. A slot starts its next course after releasing the previous raw rosters.
    const report = Promise.resolve(slots[slot])
      .then(() => loadCourseClosingReport(admin, course, userId, getCatalog))
      .catch(error => {
        console.error("강의 결과 보고서 조회 실패", course.id, error instanceof Error ? error.message : "조회 오류");
        return null;
      });
    slots[slot] = report;
    return { course, report };
  });
}
