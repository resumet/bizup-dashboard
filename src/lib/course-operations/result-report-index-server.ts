import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadDashboardCourseRows } from "@/lib/dashboard/search-courses-server";
import { configuredCourseOperationsWorkspaceId } from "./server";

export async function loadResultReportCourses(supabase: SupabaseClient, userId: string) {
  const workspaceId = configuredCourseOperationsWorkspaceId();
  const memberQuery = supabase.from("workspace_members")
    .select("workspace_id,workspaces!inner(is_primary)").eq("user_id", userId);
  const { data: membership, error } = await (workspaceId
    ? memberQuery.eq("workspace_id", workspaceId)
    : memberQuery.eq("workspaces.is_primary", true)).maybeSingle();
  if (error) throw new Error("워크스페이스 권한을 확인하지 못했습니다.", { cause: error });
  if (!membership) return null;
  const reportWorkspaceId: string = membership.workspace_id;
  const courses = await loadDashboardCourseRows(supabase, reportWorkspaceId, ["completed"]);
  return courses.map(course => ({ ...course, workspace_id: reportWorkspaceId }));
}
