import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadGoogleWorkbookSheets } from "./sheet-server";
import { canonicalGoogleSpreadsheetUrl } from "./sheet-workspace";

type Source = { dashboardId: string; courseId: string; spreadsheetId: string; sheetName: string };
type Owner = { workspaceId: string; actorId: string };

export function groupSharedSheetSources(sources: Source[]) {
  const groups = new Map<string, Source[]>();
  for (const source of sources) {
    const group = groups.get(source.spreadsheetId);
    if (group) group.push(source);
    else groups.set(source.spreadsheetId, [source]);
  }
  return Array.from(groups.values()).filter(group => group.length > 1);
}

export async function prepareBatchSheets({ workspaceId, actorId }: Owner, sources: Source[]) {
  const admin = createAdminClient();
  const records = groupSharedSheetSources(sources).map(group => ({
    id: randomUUID(), workspace_id: workspaceId, actor_id: actorId, spreadsheet_id: group[0].spreadsheetId,
    targets: Object.fromEntries(group.map(({ dashboardId, courseId, sheetName }) => [dashboardId, { courseId, sheetName }])),
  }));
  const result = new Map<string, string>();
  const purge = admin.from("ad_performance_batch_sheets").delete().lt("expires_at", new Date().toISOString());
  const [purged, inserted] = await Promise.all([purge, records.length ? admin.from("ad_performance_batch_sheets").insert(records) : null]);
  if (purged.error) console.warn("ad_performance_batch_cleanup_failed", purged.error.code);
  if (inserted?.error) {
    console.warn("ad_performance_batch_prepare_failed", inserted.error.code);
    return result;
  }
  for (const record of records) {
    for (const dashboardId of Object.keys(record.targets)) result.set(dashboardId, record.id);
  }
  return result;
}

export async function loadBatchSheet(batchId: string, source: Source & Owner): Promise<string[][] | null> {
  const admin = createAdminClient();
  const read = async () => {
    const { data, error } = await admin.rpc("read_ad_performance_batch_sheet", {
      p_batch_id: batchId, p_workspace_id: source.workspaceId, p_actor_id: source.actorId,
      p_dashboard_id: source.dashboardId, p_course_id: source.courseId,
      p_spreadsheet_id: source.spreadsheetId, p_sheet_name: source.sheetName,
    });
    if (error) console.warn("ad_performance_batch_read_failed", error.code);
    return data as { rows: string[][] | null; names: string[] | null } | null;
  };
  const snapshot = await read();
  if (!snapshot?.names) return snapshot?.rows ?? null;
  let sheets: Map<string, string[][]>;
  try {
    sheets = await loadGoogleWorkbookSheets(canonicalGoogleSpreadsheetUrl(source.spreadsheetId), snapshot.names);
  } catch {
    // The current tab can still be available when a different tab fails.
    return null;
  }
  // A missing tab is retried independently by its own dashboard update.
  const { data: winner, error } = await admin.from("ad_performance_batch_sheets")
    .update({ sheet_rows: Object.fromEntries(sheets) }).eq("id", batchId)
    .eq("workspace_id", source.workspaceId).eq("actor_id", source.actorId)
    .is("sheet_rows", null).gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (error) console.warn("ad_performance_batch_store_failed", error.code);
  if (winner || error) return sheets.get(source.sheetName) ?? null;
  // Concurrent requests must use the same winning snapshot.
  return (await read())?.rows ?? null;
}
