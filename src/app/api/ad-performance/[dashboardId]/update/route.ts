import { z } from "zod";
import { createHash } from "node:crypto";
import { chatMemberBaseline } from "@/lib/ad-performance/chat-member-preview";
import { adPerformanceDataRows, currentSeoulDate, filterAdPerformanceSourceRowsBeforeDate, resolveAdPerformanceSourceDate } from "@/lib/ad-performance/sheet-workspace";
import { loadBatchSheet } from "@/lib/ad-performance/batch-sheet-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { authorizeFreeStudents, loadFreeStudents } from "@/lib/free-students/server";
import { mergeLandingApplicants } from "@/lib/free-students/model";
import { readApplicantVersion, saveFetchedApplicants } from "@/lib/free-students/sync";
import { loadAdLandingApplicants } from "@/lib/ad-performance/landing-applicants";
import { trackingFromApplicants } from "@/lib/ad-performance/applicant-tracking";
import { authorizeAdPerformanceDashboard, loadAdPerformanceSheetState, loadGoogleWorkbook, persistAdPerformanceSheetState, removeAdPerformanceTrackingFile } from "@/lib/ad-performance/sheet-server";
import { applyTrackingToSheet } from "@/lib/ad-performance/sheet-update";
import { createSheetUpdatePreview } from "@/lib/ad-performance/sheet-update-review";
import { manualSourceDigest, readManualPreview, reusableManualPreview, storeManualPreview } from "@/lib/ad-performance/manual-update-preview";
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
      z.object({ action: z.enum(["preview", "confirm"]), version: z.number().optional(), fingerprint: z.string().optional() }),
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
    const current = state;
    const courseId = courseContext.course.id as string;
    const scope = { workspaceId: membership.workspace_id, dashboardId, actorId: user.id };
    const day = currentSeoulDate();
    const cached = input.action === "confirm" && input.fingerprint && input.version === current.version
      ? await readManualPreview(scope, input.fingerprint) : null;
    const versions = cached?.source_versions;
    const previousSheet = versions?.sheet && versions.day === day && versions.startDate === context.startDate
      && cached?.next_state.spreadsheetId === current.spreadsheetId && cached.next_state.sheetName === current.sheetName
      ? { version: versions.sheet, rows: cached.next_state.sourceRows } : undefined;
    const previousApplicants = !googleLandingUrl && cached && cached.roster_version === before
      && versions?.courseId === courseId && versions.landingUrl === landingUrl ? versions.applicants : undefined;

    async function readSheetRows() {
      if (input.action === "update-ongoing" && input.batchId) {
        const rows = await loadBatchSheet(input.batchId, { ...scope, courseId, spreadsheetId: current.spreadsheetId, sheetName: current.sheetName });
        if (rows) return { rows: filterAdPerformanceSourceRowsBeforeDate(rows, context.startDate, day), version: undefined };
      }
      const workbook = await loadGoogleWorkbook(current.spreadsheetUrl, context.startDate, current.sheetName, previousSheet);
      return { rows: workbook.sheets[0].rows, version: workbook.version };
    }
    const [sheet, { base, googleRows }] = await Promise.all([
      readSheetRows(), loadAdLandingApplicants(landingUrl, googleLandingUrl, previousApplicants),
    ]);
    const applicantDigest = base?.rows === null ? versions!.applicantDigest : createHash("sha256").update(JSON.stringify(base?.rows ?? [])).digest("hex");
    const sourceDigest = input.action === "update-ongoing" ? "" : manualSourceDigest({
      scope, courseId, startDate: context.startDate, day, version: current.version,
      spreadsheetId: current.spreadsheetId, sheetName: current.sheetName, sheetRows: sheet.rows, landingUrl, applicantDigest,
      googleLandingUrl, googleApplicantDigest: createHash("sha256").update(JSON.stringify(googleRows)).digest("hex"),
    });
    let next = input.action === "confirm" ? reusableManualPreview(cached, input, sourceDigest, before) : null;
    let rosterVersion = before;
    if (!next) {
      if (input.action !== "update-ongoing") await refreshCreativeData(membership.workspace_id, user.id);
      let rows = base ? base.rows : [];
      if (rows === null) {
        const snapshot = await loadFreeStudents(admin, courseId);
        if (!snapshot || snapshot.updated_at !== before || snapshot.source_url !== landingUrl) throw new Error("신청자 명단이 변경되었습니다. 업데이트를 다시 눌러 주세요.");
        rows = snapshot.rows;
      } else {
        const savedApplicants = await saveFetchedApplicants(courseContext, mergeLandingApplicants(rows, googleRows), before);
        rosterVersion = savedApplicants.updated_at;
      }
      next = applyTrackingToSheet({ ...current, sourceRows: sheet.rows, trackingFileName: null },
        trackingFromApplicants(rows, day, googleRows), context.startDate);
      if (input.action !== "update-ongoing") {
        const preview = createSheetUpdatePreview({ current, next, startDate: context.startDate, dashboardId, actorId: user.id, fileDigest: sourceDigest });
        await storeManualPreview(scope, {
          fingerprint: preview.fingerprint, source_digest: sourceDigest, next_state: next, roster_version: rosterVersion,
          source_versions: { day, startDate: context.startDate, courseId, landingUrl, sheet: sheet.version, applicants: googleLandingUrl ? undefined : base?.version, applicantDigest },
        });
        const changed = input.action === "confirm";
        return Response.json({ preview, ...(changed && { message: "원본 또는 미리보기가 변경되었습니다. 변경 내역을 다시 확인해 주세요." }) },
          { status: changed ? 409 : 200, headers: { "Cache-Control": "private, no-store" } });
      }
    }
    if (landingUrl && !rosterVersion) throw new Error("신청자 명단이 변경되었습니다. 업데이트를 다시 눌러 주세요.");
    const saved = await persistAdPerformanceSheetState({ context, actorId: user.id, expectedVersion: current.version, state: next,
      manualUpdate: { courseId, landingUrl, googleLandingUrl, rosterVersion: landingUrl ? rosterVersion : null, requireOngoing: input.action === "update-ongoing" } });
    if (current.tracking?.sourceStoragePath) await removeAdPerformanceTrackingFile(current.tracking.sourceStoragePath);
    const latestMetricDate = adPerformanceDataRows(next.sourceRows, context.startDate, next.tracking)
      .map(row => resolveAdPerformanceSourceDate(row[0], context.startDate))
      .filter((date): date is string => Boolean(date)).sort().at(-1);
    return Response.json({ saved: true, ...saved,
      chatBaseline: latestMetricDate ? chatMemberBaseline(latestMetricDate, next.manualInputs) : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return adPerformanceErrorResponse(error); }
}
