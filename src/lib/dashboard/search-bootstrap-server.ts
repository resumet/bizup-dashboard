import "server-only";

import { configuredCourseOperationsWorkspaceId } from "@/lib/course-operations/server";
import { ACTIVE_COURSE_STATUSES } from "@/lib/course-operations/course-status";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { dashboardSearchCourses, type DashboardSearchCourseRow } from "./course-metadata";
import { normalizeDashboardMenuSearchKeywordSettings } from "./menu-search-keywords";

export async function dashboardSearchMenu() {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  try {
    const user = await getAuthenticatedUser(await createClient());
    if (!user) return Response.json({ message: "로그인이 필요합니다." }, { status: 401, headers });
    const { data, error } = await createAdminClient().rpc("load_dashboard_search_menu", {
      p_user: user.id, p_workspace: configuredCourseOperationsWorkspaceId() || null,
      p_statuses: [...ACTIVE_COURSE_STATUSES, "preparing", "completed"],
    });
    if (error || !data) throw new Error();
    if (data.status === 403) return Response.json({ message: "검색 권한이 없습니다." }, { status: 403, headers });
    if (data.status !== 200) throw new Error();
    const courses = sortByNearestWebinar(data.courses as DashboardSearchCourseRow[]);
    const settings = normalizeDashboardMenuSearchKeywordSettings({ keywords: data.keywords });
    return Response.json({ courses: dashboardSearchCourses(courses), customKeywords: settings.keywords }, { headers });
  } catch {
    return Response.json({ message: "검색 메뉴를 불러오지 못했습니다." }, { status: 500, headers });
  }
}
