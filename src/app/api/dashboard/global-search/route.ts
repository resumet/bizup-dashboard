import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { dashboardSearchCourses, type DashboardSearchCourseRow } from "@/lib/dashboard/course-metadata";
import { loadDashboardMenuSearchKeywordSettings } from "@/lib/admin/menu-search-keywords-storage";
import { calendarContext, calendarFailure, calendarResponse } from "@/lib/shared-calendar/server";

async function loadSearchCourses({ supabase, workspaceId }: Awaited<ReturnType<typeof calendarContext>>) {
  const pageSize = 500;
  const rows: DashboardSearchCourseRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("courses")
      .select("id,name,instructor_name,cohort,free_webinar_at,status")
      .eq("workspace_id", workspaceId)
      .in("status", ["ongoing", "completed"])
      .order("updated_at", { ascending: false })
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`검색용 강의 조회 실패: ${error.code}`);
    rows.push(...data);
    if (data.length < pageSize) return dashboardSearchCourses(sortByNearestWebinar(rows));
  }
}

export async function GET() {
  try {
    const context = await calendarContext();
    const [courses, settings] = await Promise.all([
      loadSearchCourses(context),
      loadDashboardMenuSearchKeywordSettings(context.workspaceId),
    ]);
    return calendarResponse({ courses, customKeywords: settings.keywords });
  } catch (error) {
    return calendarFailure(error);
  }
}
