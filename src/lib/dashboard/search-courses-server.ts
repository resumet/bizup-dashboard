import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { ACTIVE_COURSE_STATUSES, type CourseStatus } from "@/lib/course-operations/course-status";
import type { DashboardSearchCourseRow } from "./course-metadata";

export async function loadDashboardCourseRows(supabase: SupabaseClient, workspaceId: string, statuses: readonly CourseStatus[] = [...ACTIVE_COURSE_STATUSES, "preparing", "completed"]) {
  const pageSize = 500;
  const rows: DashboardSearchCourseRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("courses")
      .select("id,name,instructor_name,instructor_nickname,cohort,free_webinar_at,status")
      .eq("workspace_id", workspaceId)
      .in("status", statuses)
      .order("updated_at", { ascending: false })
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`검색용 강의 조회 실패: ${error.code}`);
    rows.push(...data);
    if (data.length < pageSize) return sortByNearestWebinar(rows);
  }
}
