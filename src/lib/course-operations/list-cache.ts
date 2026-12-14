import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";

import { chatAudienceAlert } from "@/lib/ad-performance/chat-alert";
import { createAdminClient } from "@/lib/supabase/admin";
import { countCoursePageLinks } from "./course-page-links";
import { isCourseStatus, type CourseStatus } from "./course-status";
import { normalizeRequiredTasks } from "./required-tasks";
import { toKoreaDate } from "./schedule";
import type { CourseListItem } from "./types";
import { sortByNearestWebinar } from "./webinar-proximity";

export const COURSE_OPERATIONS_LIST_CACHE_TAG = "course-operations-list";
export const COURSE_OPERATIONS_LIST_REVALIDATE_SECONDS = 300;

const cacheOptions = {
  tags: [COURSE_OPERATIONS_LIST_CACHE_TAG],
  revalidate: COURSE_OPERATIONS_LIST_REVALIDATE_SECONDS,
};
const pageSize = 500;

type CourseActivity = {
  course_id: string;
  wbs_total_item_count: number;
  wbs_overdue_item_count: number;
  google_ad_lead_cost: number | null;
  meta_ad_lead_cost: number | null;
  ad_performance_dashboard_id: string | null;
  ad_leads: number;
  chat_room_members: number | null;
  free_applicant_count: number | null;
};

const loadCourseGroupRows = unstable_cache(async (workspaceId: string, status: CourseStatus) => {
  const admin = createAdminClient();
  const courses = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.from("courses")
      .select("id,status,name,instructor_name,banner_image_path,free_webinar_at,starts_at,updated_at,cohort,required_tasks,landing_page_link,landing_page_qr_link,basic_payment_page_link,payment_link")
      .eq("workspace_id", workspaceId).eq("status", status)
      .order("updated_at", { ascending: false }).order("id").range(offset, offset + pageSize - 1);
    if (error) throw new Error(`강의 목록 조회 실패 (${error.code}): ${error.message}`);
    for (const row of data) {
      courses.push({
        id: row.id, status, name: row.name, instructor_name: row.instructor_name, cohort: row.cohort,
        banner_image_path: row.banner_image_path, free_webinar_at: row.free_webinar_at,
        starts_at: row.starts_at, updated_at: row.updated_at,
        required_tasks: normalizeRequiredTasks(row.required_tasks),
        course_page_link_count: countCoursePageLinks(row),
      });
    }
    if (data.length < pageSize) return courses;
  }
}, [COURSE_OPERATIONS_LIST_CACHE_TAG, "group-rows"], cacheOptions);

// `unstable_cache` serializes its return value between requests. Store plain
// rows here (rather than a Map), then rebuild the lookup map per request.
const loadGroupActivityRows = unstable_cache(async (workspaceId: string, status: CourseStatus, today: string) => {
  const admin = createAdminClient();
  const activity: CourseActivity[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.rpc("course_operations_list_activity", {
      p_workspace_id: workspaceId, p_status: status, p_today: today,
    }).order("course_id").range(offset, offset + pageSize - 1);
    if (error) throw new Error(`강의 운영 현황 조회 실패 (${error.code}): ${error.message}`);
    activity.push(...(data as CourseActivity[]));
    if (data.length < pageSize) return activity;
  }
}, [COURSE_OPERATIONS_LIST_CACHE_TAG, "group-activity"], cacheOptions);

async function loadGroupActivity(workspaceId: string, status: CourseStatus, today: string) {
  const rows = await loadGroupActivityRows(workspaceId, status, today);
  return new Map(rows.map(row => [row.course_id, row] as const));
}

export async function getCourseListGroup(
  workspaceId: string, status: CourseStatus, today = toKoreaDate(new Date().toISOString()),
): Promise<CourseListItem[]> {
  const [courses, activity] = await Promise.all([
    loadCourseGroupRows(workspaceId, status), loadGroupActivity(workspaceId, status, today),
  ]);
  const items = courses.flatMap(course => {
    const stats = activity.get(course.id);
    // A status change may arrive while the course rows are being read.
    if (!stats) return [];
    return [{
      ...course, wbs_total_item_count: stats.wbs_total_item_count, wbs_overdue_item_count: stats.wbs_overdue_item_count,
      google_ad_lead_cost: stats.google_ad_lead_cost, meta_ad_lead_cost: stats.meta_ad_lead_cost,
      ad_performance_dashboard_id: stats.ad_performance_dashboard_id, free_applicant_count: stats.free_applicant_count,
      chatRoomMembers: stats.chat_room_members,
      chatAudienceAlert: chatAudienceAlert(stats.ad_leads, stats.chat_room_members) ?? undefined,
    }];
  });
  return sortByNearestWebinar(items, today);
}

export const getCourseListStatusCounts = unstable_cache(async (workspaceId: string) => {
  const { data, error } = await createAdminClient().rpc("course_operations_status_counts", { p_workspace_id: workspaceId });
  if (error) throw new Error(`강의 상태별 건수 조회 실패 (${error.code}): ${error.message}`);
  const counts: Record<CourseStatus, number> = { ongoing: 0, encore: 0, preparing: 0, completed: 0, canceled: 0, on_hold: 0 };
  for (const row of data as { status: string; course_count: number }[]) {
    if (isCourseStatus(row.status)) counts[row.status] = Number(row.course_count);
  }
  return counts;
}, [COURSE_OPERATIONS_LIST_CACHE_TAG, "status-counts-v2"], cacheOptions);

export function invalidateCourseOperationsList() {
  revalidateTag(COURSE_OPERATIONS_LIST_CACHE_TAG, { expire: 0 });
}
