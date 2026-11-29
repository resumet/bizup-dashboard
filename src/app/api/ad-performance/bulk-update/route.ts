import { refreshCreativeData } from "@/lib/ad-creative/refresh";
import { prepareBatchSheets } from "@/lib/ad-performance/batch-sheet-server";
import { adPerformanceErrorResponse } from "@/lib/ad-performance/validation";
import { requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 180;

type SheetLink = { spreadsheet_id: string; sheet_name: string };
type BulkCourse = {
  id: string; name: string; free_webinar_at: string | null; free_kakao_room_1_link: string | null; free_kakao_room_2_link: string | null;
  dashboards: { id: string; sheet: SheetLink | null }[];
};

export async function POST() {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const admin = createAdminClient();
    const rows: BulkCourse[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await admin.from("courses").select("id,name,free_webinar_at,free_kakao_room_1_link,free_kakao_room_2_link,dashboards:ad_performance_dashboards(id,sheet:ad_performance_sheet_states(spreadsheet_id,sheet_name))")
        .eq("workspace_id", membership.workspace_id).eq("status", "ongoing")
        .eq("dashboards.workspace_id", membership.workspace_id).eq("dashboards.service_scope", "bizup")
        .order("id").range(offset, offset + pageSize - 1).overrideTypes<BulkCourse[], { merge: false }>();
      if (error) throw new Error("업데이트할 강의를 불러오지 못했습니다.");
      rows.push(...data);
      if (data.length < pageSize) break;
    }
    const sources = rows.flatMap(row => {
      const dashboard = row.dashboards[0];
      return dashboard?.sheet ? [{ courseId: row.id, dashboardId: dashboard.id, spreadsheetId: dashboard.sheet.spreadsheet_id, sheetName: dashboard.sheet.sheet_name }] : [];
    });
    const [batchIds, creativeError] = await Promise.all([
      prepareBatchSheets({ workspaceId: membership.workspace_id, actorId: user.id }, sources),
      rows.some(row => row.dashboards.length) ? refreshCreativeData(membership.workspace_id, user.id)
        .then(() => "", (error: unknown) => error instanceof Error ? error.message : "공통 소재성과를 갱신하지 못했습니다.") : "",
    ]);
    const courses = sortByNearestWebinar(rows).map(row => {
      const dashboardId = row.dashboards[0]?.id ?? null;
      return { courseId: row.id, name: row.name, dashboardId, batchId: dashboardId ? batchIds.get(dashboardId) : undefined,
        kakaoUrl: row.free_kakao_room_1_link || row.free_kakao_room_2_link || "" };
    });
    return Response.json({ courses, creativeError }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return adPerformanceErrorResponse(error); }
}
