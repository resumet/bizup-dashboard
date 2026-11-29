import { dashboardSearchCourses } from "@/lib/dashboard/course-metadata";
import { loadDashboardCourseRows } from "@/lib/dashboard/search-courses-server";
import { loadDashboardMenuSearchKeywordSettings } from "@/lib/admin/menu-search-keywords-storage";
import { calendarContext, calendarFailure, calendarResponse } from "@/lib/shared-calendar/server";

export async function GET() {
  try {
    const context = await calendarContext();
    const [courses, settings] = await Promise.all([
      loadDashboardCourseRows(context.supabase, context.workspaceId),
      loadDashboardMenuSearchKeywordSettings(context.workspaceId),
    ]);
    return calendarResponse({ courses: dashboardSearchCourses(courses), customKeywords: settings.keywords });
  } catch (error) {
    return calendarFailure(error);
  }
}
