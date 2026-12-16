import "server-only";
import { summarizeApplicants } from "@/lib/free-students/summary";
import { toKoreaDate } from "./schedule";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPaidRosterSnapshot } from "@/lib/course-orders/server";
import { loadFreeStudents } from "@/lib/free-students/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadChannelSuggestions } from "@/lib/youtube-management/server";
import { summarizeClosingReport } from "./closing-report";
import { loadClosingYoutubeContext } from "./closing-report-channels";
import { loadReportCourses } from "@/lib/reports/courses-server";

export type CourseClosingReportData = ReturnType<typeof summarizeClosingReport> & {
  applicationSummary: ReturnType<typeof summarizeApplicants>;
  liveDay: string | null;
  hasRoster: boolean;
  applicantCount: number;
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
  const applicationSummary = summarizeApplicants(applicants, liveDay);
  if (!applicants.length) {
    const payments = await loadPaidRosterSnapshot(admin, course.id, userId);
    return { ...summarizeClosingReport([], payments, null), applicationSummary, liveDay, hasRoster: roster !== null, applicantCount: 0, channelLoadFailed: false };
  }

  const [payments, youtube] = await Promise.allSettled([
    loadPaidRosterSnapshot(admin, course.id, userId),
    loadClosingYoutubeContext(admin, course.workspace_id, course.id, applicants, getCatalog?.()),
  ]);
  if (payments.status === "rejected") throw payments.reason;
  if (youtube.status === "rejected") {
    console.error("종료 보고서 유튜브 성과 조회 실패", course.id, youtube.reason instanceof Error ? youtube.reason.message : "조회 오류");
  }
  return {
    ...summarizeClosingReport(applicants, payments.value, youtube.status === "fulfilled" ? youtube.value : null),
    applicationSummary,
    liveDay,
    hasRoster: true,
    applicantCount: applicants.length,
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
