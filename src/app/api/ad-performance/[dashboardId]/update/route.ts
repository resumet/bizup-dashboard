import { z } from "zod";
import { chatMemberBaseline } from "@/lib/ad-performance/chat-member-preview";
import { adPerformanceDataRows, currentSeoulDate, filterAdPerformanceSourceRowsBeforeDate, resolveAdPerformanceSourceDate } from "@/lib/ad-performance/sheet-workspace";
import { loadBatchSheet } from "@/lib/ad-performance/batch-sheet-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { authorizeFreeStudents } from "@/lib/free-students/server";
import { mergeLandingApplicants } from "@/lib/free-students/model";
import { readApplicantVersion } from "@/lib/free-students/sync";
import { loadAdLandingApplicants } from "@/lib/ad-performance/landing-applicants";
import { trackingFromApplicants } from "@/lib/ad-performance/applicant-tracking";
import { authorizeAdPerformanceDashboard, loadAdPerformanceSheetState, loadGoogleWorkbook, persistAdPerformanceSheetState, removeAdPerformanceTrackingFile } from "@/lib/ad-performance/sheet-server";
import { applyTrackingToSheet } from "@/lib/ad-performance/sheet-update";
import { adPerformanceErrorResponse } from "@/lib/ad-performance/validation";
import { refreshCreativeData } from "@/lib/ad-creative/refresh";

export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(request: Request, { params }: { params: Promise<{ dashboardId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const { dashboardId } = await params;
    const context = await authorizeAdPerformanceDashboard(z.uuid().parse(dashboardId), membership.workspace_id);
    if (context.serviceScope !== "bizup") throw new Error("무료 신청자 명단 업데이트는 비즈업 강의에서 사용할 수 있습니다.");
    const input = z.discriminatedUnion("action", [
      z.object({ action: z.literal("update"), version: z.number().int().nonnegative() }),
      z.object({ action: z.literal("update-ongoing"), courseId: z.uuid(), batchId: z.uuid().optional() }),
    ]).parse(await request.json());
    const admin = createAdminClient();
    function readLinkedDashboard() {
      const query = admin.from("ad_performance_dashboards").select("course_id,start_date,courses!inner(status)")
        .eq("id", dashboardId).eq("workspace_id", membership.workspace_id).eq("service_scope", "bizup");
      if (input.action === "update-ongoing") query.eq("course_id", input.courseId).eq("courses.status", "ongoing");
      return query.maybeSingle();
    }
    const dashboard = await readLinkedDashboard();
    if (dashboard.error) throw new Error("연결된 강의를 확인하지 못했습니다.");
    if (!dashboard.data?.course_id) throw new Error(input.action === "update-ongoing" ? "강의 연결 또는 진행 상태가 변경되었습니다." : "광고 사전설정에서 강의를 먼저 연결해 주세요.");
    const courseContext = await authorizeFreeStudents(dashboard.data.course_id);
    if (courseContext.course.workspace_id !== membership.workspace_id) throw new Error("연결된 강의에 접근할 수 없습니다.");
    const landingUrl = courseContext.course.landing_page_link?.trim() ?? "";
    const googleLandingUrl = courseContext.course.google_landing_page_link?.trim() ?? "";
    const [state, before] = await Promise.all([
      loadAdPerformanceSheetState(dashboardId, context.startDate), landingUrl || googleLandingUrl ? readApplicantVersion(courseContext) : null,
    ]);
    if (!state) throw new Error("원본 시트를 먼저 연결해 주세요.");
    if (input.action === "update" && input.version !== state.version) {
      throw new Error("시트가 변경되었습니다. 새로고침 후 다시 업데이트해 주세요.");
    }
    const current = state;
    const courseId = courseContext.course.id as string;
    const scope = { workspaceId: membership.workspace_id, dashboardId, actorId: user.id };
    const day = currentSeoulDate();
    async function readSheetRows() {
      if (input.action === "update-ongoing" && input.batchId) {
        const rows = await loadBatchSheet(input.batchId, { ...scope, courseId, spreadsheetId: current.spreadsheetId, sheetName: current.sheetName });
        if (rows) return filterAdPerformanceSourceRowsBeforeDate(rows, context.startDate, day);
      }
      const workbook = await loadGoogleWorkbook(current.spreadsheetUrl, context.startDate, current.sheetName);
      return workbook.sheets[0].rows;
    }
    const [sourceRows, { base, googleRows }] = await Promise.all([
      readSheetRows(), loadAdLandingApplicants(landingUrl, googleLandingUrl),
    ]);
    if (base?.rows === null) throw new Error("무료 신청자 명단을 다시 불러와 주세요.");
    const rows = base?.rows ?? [];
    const next = applyTrackingToSheet({ ...current, sourceRows, trackingFileName: null },
      trackingFromApplicants(rows, day, googleRows), context.startDate);
    if (input.action === "update") await refreshCreativeData(membership.workspace_id, user.id);
    const saved = await persistAdPerformanceSheetState({
      context, actorId: user.id, expectedVersion: current.version, state: next,
      manualUpdate: {
        courseId, landingUrl, googleLandingUrl, rosterVersion: before, requireOngoing: input.action === "update-ongoing",
        applicants: mergeLandingApplicants(rows, googleRows),
      },
    });
    if (current.tracking?.sourceStoragePath) await removeAdPerformanceTrackingFile(current.tracking.sourceStoragePath);
    const latestMetricDate = adPerformanceDataRows(next.sourceRows, context.startDate, next.tracking, next.manualInputs)
      .map(row => resolveAdPerformanceSourceDate(row[0], context.startDate))
      .filter((date): date is string => Boolean(date)).sort().at(-1);
    return Response.json({ saved: true, ...saved,
      chatBaseline: latestMetricDate ? chatMemberBaseline(latestMetricDate, next.manualInputs) : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return adPerformanceErrorResponse(error); }
}
