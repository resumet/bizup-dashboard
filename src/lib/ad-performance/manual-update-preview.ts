import "server-only";
import { createHash } from "node:crypto";
import { DEFAULT_PAID_LANDING_RULES } from "@/lib/admin/meaning-tracking";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SourceVersion } from "../source-version";
import type { AdPerformanceSheetState } from "./types";

export type ManualPreviewScope = { dashboardId: string; workspaceId: string; actorId: string };
type CachedPreview = {
  fingerprint: string; source_digest: string; roster_version: string | null; next_state: AdPerformanceSheetState;
  source_versions: { day: string; startDate: string; courseId: string; landingUrl: string; sheet?: SourceVersion; applicants?: SourceVersion; applicantDigest: string };
};

export function manualSourceDigest(input: {
  scope: ManualPreviewScope; courseId: string; startDate: string; day: string; version: number;
  spreadsheetId: string; sheetName: string; sheetRows: string[][]; landingUrl: string; applicantDigest: string;
  googleLandingUrl: string; googleApplicantDigest: string;
}) {
  return createHash("sha256").update(JSON.stringify([input, DEFAULT_PAID_LANDING_RULES])).digest("hex");
}

export function reusableManualPreview(
  cached: CachedPreview | null, requested: { fingerprint?: string; version?: number },
  sourceDigest: string, rosterVersion: string | null,
) {
  return cached && cached.fingerprint === requested.fingerprint
    && cached.next_state.version === requested.version && cached.source_digest === sourceDigest
    && (!cached.source_versions.landingUrl || rosterVersion !== null) && cached.roster_version === rosterVersion
    ? cached.next_state : null;
}

export async function readManualPreview(scope: ManualPreviewScope, fingerprint: string) {
  const result = await createAdminClient().from("ad_performance_manual_previews")
    .select("fingerprint,source_digest,source_versions,roster_version,next_state")
    .eq("dashboard_id", scope.dashboardId).eq("workspace_id", scope.workspaceId).eq("actor_id", scope.actorId)
    .eq("fingerprint", fingerprint).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (result.error) throw new Error("미리보기 조회에 실패했습니다.");
  return result.data as CachedPreview | null;
}

export async function storeManualPreview(scope: ManualPreviewScope, preview: CachedPreview) {
  const db = createAdminClient();
  const now = Date.now();
  const result = await db.from("ad_performance_manual_previews").upsert({
    workspace_id: scope.workspaceId, dashboard_id: scope.dashboardId, actor_id: scope.actorId,
    ...preview, expires_at: new Date(now + 5 * 60_000).toISOString(),
  }, { onConflict: "dashboard_id,actor_id" });
  if (result.error) throw new Error("미리보기 저장에 실패했습니다.");
  const cleanup = await db.from("ad_performance_manual_previews").delete().lt("expires_at", new Date(now).toISOString());
  if (cleanup.error) console.warn("ad_performance_preview_cleanup_failed", cleanup.error.code);
}
