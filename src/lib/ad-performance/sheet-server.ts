import "server-only";
import { applyTrackingToSheet } from "./sheet-update";

import { randomUUID } from "node:crypto";
import { parse as parseCsv } from "csv-parse/sync";
import readXlsxFile, { readSheet } from "read-excel-file/node";
import { sourceRequestHeaders, sourceVersion, type SourceVersion } from "../source-version";

import {
  MEANING_TRACKING_SHEET_NAME,
  parseMeaningTrackingApplyList,
  parseMeaningTrackingSheet,
} from "@/lib/admin/meaning-tracking";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Applicant } from "@/lib/free-students/model";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import type {
  AdPerformanceSheetState,
  AdPerformanceTrackingImport,
} from "./types";
import {
  AD_PERFORMANCE_MAX_TRACKING_BYTES,
  AD_PERFORMANCE_MAX_WORKBOOK_BYTES,
  buildAdPerformanceMetricSnapshot,
  canonicalGoogleSpreadsheetUrl,
  extractGoogleSpreadsheetId,
  filterAdPerformanceSourceRowsBeforeDate,
  normalizeAdPerformanceSourceRows,
  sanitizeSheetManualInputs,
} from "./sheet-workspace";

type SheetStateRow = {
  spreadsheet_url: string;
  spreadsheet_id: string;
  sheet_name: string;
  source_rows: unknown;
  tracking_file_name: string | null;
  tracking_data: unknown;
  manual_inputs: unknown;
  version: number;
  updated_at: string;
};

export const AD_PERFORMANCE_TRACKING_BUCKET =
  "ad-performance-tracking-files";
const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CSV_CONTENT_TYPE = "text/csv";

type TrackingFileFormat = "csv" | "xlsx";

export type AdPerformanceDashboardContext = {
  dashboardId: string;
  workspaceId: string;
  startDate: string;
  serviceScope: "bizup" | "external_marketing";
};

const EXTERNAL_MARKETING_PAID_LANDING_RULES = {
  channel: "자체광고",
  metaMedia: "메타광고",
  googleMedia: "구글",
} as const;

export type GoogleWorkbookSheet = {
  name: string;
  rows: string[][];
};

function trackingImport(value: unknown): AdPerformanceTrackingImport | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Partial<AdPerformanceTrackingImport>;
  if (
    !candidate.dailyByDate ||
    typeof candidate.dailyByDate !== "object" ||
    !Array.isArray(candidate.organicChannels) ||
    typeof candidate.matchedRowCount !== "number"
  ) {
    return null;
  }
  return {
    ...(candidate as AdPerformanceTrackingImport),
    sourceStoragePath:
      typeof candidate.sourceStoragePath === "string"
        ? candidate.sourceStoragePath
        : undefined,
  };
}

function trackingStoragePrefix(context: AdPerformanceDashboardContext) {
  return `${context.workspaceId}/${context.dashboardId}/`;
}

function trackingFileFormat(fileName: string): TrackingFileFormat | null {
  const lowerName = fileName.toLocaleLowerCase("ko-KR");
  if (lowerName.endsWith(".csv")) return "csv";
  if (lowerName.endsWith(".xlsx")) return "xlsx";
  return null;
}

export function isAdPerformanceTrackingStoragePath(
  context: AdPerformanceDashboardContext,
  value: string,
) {
  return value.startsWith(trackingStoragePrefix(context));
}

export async function storeAdPerformanceTrackingFile(
  context: AdPerformanceDashboardContext,
  file: File,
) {
  const format = trackingFileFormat(file.name);
  if (!format) throw new Error(".xlsx 또는 .csv 파일만 추가할 수 있습니다.");
  const path = `${trackingStoragePrefix(context)}${randomUUID()}.${format}`;
  const admin = createAdminClient();
  const { error } = await admin.storage
    .from(AD_PERFORMANCE_TRACKING_BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), {
      contentType: format === "csv" ? CSV_CONTENT_TYPE : XLSX_CONTENT_TYPE,
      upsert: false,
    });
  if (error) throw new Error(`유입 엑셀 원본 저장 실패: ${error.message}`);
  return path;
}

export async function removeAdPerformanceTrackingFile(path: string | null) {
  if (!path) return;
  const admin = createAdminClient();
  await admin.storage.from(AD_PERFORMANCE_TRACKING_BUCKET).remove([path]);
}

export async function downloadAdPerformanceTrackingFile(
  context: AdPerformanceDashboardContext,
  path: string,
) {
  if (!isAdPerformanceTrackingStoragePath(context, path)) {
    throw new Error("저장된 유입 엑셀 경로가 올바르지 않습니다.");
  }
  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(AD_PERFORMANCE_TRACKING_BUCKET)
    .download(path);
  if (error || !data) throw new Error("저장된 유입 엑셀 원본을 찾을 수 없습니다.");
  return data;
}

export function toAdPerformanceSheetState(
  row: SheetStateRow,
): AdPerformanceSheetState {
  return {
    spreadsheetUrl: row.spreadsheet_url,
    spreadsheetId: row.spreadsheet_id,
    sheetName: row.sheet_name,
    sourceRows: normalizeAdPerformanceSourceRows(
      Array.isArray(row.source_rows) ? row.source_rows : [],
    ),
    trackingFileName: row.tracking_file_name,
    tracking: trackingImport(row.tracking_data),
    manualInputs: sanitizeSheetManualInputs(row.manual_inputs),
    version: Number(row.version),
    updatedAt: row.updated_at,
  };
}

export async function authorizeAdPerformanceDashboard(
  dashboardId: string,
  workspaceId: string,
): Promise<AdPerformanceDashboardContext> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ad_performance_dashboards")
    .select("id,workspace_id,start_date,service_scope")
    .eq("workspace_id", workspaceId)
    .eq("id", dashboardId)
    .maybeSingle();
  if (error) throw new Error(`광고성과 조회 실패: ${error.code}`);
  if (!data) throw new Error("NOT_FOUND");
  return {
    dashboardId: data.id as string,
    workspaceId: data.workspace_id as string,
    startDate: data.start_date as string,
    serviceScope: data.service_scope === "external_marketing"
      ? "external_marketing"
      : "bizup",
  };
}

export async function loadAdPerformanceSheetState(
  dashboardId: string,
  dashboardStartDate?: string,
): Promise<AdPerformanceSheetState | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ad_performance_sheet_states")
    .select(
      "spreadsheet_url,spreadsheet_id,sheet_name,source_rows,tracking_file_name,tracking_data,manual_inputs,version,updated_at",
    )
    .eq("dashboard_id", dashboardId)
    .maybeSingle();
  if (error) {
    if (/PGRST20[45]|42P01/u.test(error.code ?? "")) return null;
    throw new Error(`원본 시트 연결 조회 실패: ${error.code}`);
  }
  if (!data) return null;
  const state = toAdPerformanceSheetState(data as SheetStateRow);
  const filtered = dashboardStartDate
    ? {
        ...state,
        sourceRows: filterAdPerformanceSourceRowsBeforeDate(
          state.sourceRows,
          dashboardStartDate,
        ),
      }
    : state;
  return dashboardStartDate && filtered.tracking?.googleDedicatedCountsByDate
    ? applyTrackingToSheet(filtered, filtered.tracking, dashboardStartDate)
    : filtered;
}

export async function loadAdPerformanceSheetSyncState(dashboardId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ad_performance_sheet_states")
    .select("version,updated_at,tracking_file_name")
    .eq("dashboard_id", dashboardId)
    .maybeSingle();
  if (error) {
    if (/PGRST20[45]|42P01/u.test(error.code ?? "")) return null;
    throw new Error(`원본 시트 동기화 상태 조회 실패: ${error.code}`);
  }
  if (!data) return null;
  return {
    version: Number(data.version),
    updatedAt: data.updated_at as string,
    trackingFileName: data.tracking_file_name as string | null,
  };
}

async function responseBuffer(response: Response, maximumBytes: number) {
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > maximumBytes) {
    throw new Error("원본 파일 용량이 너무 큽니다.");
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > maximumBytes) {
    throw new Error("원본 파일 용량이 너무 큽니다.");
  }
  return buffer;
}

const GOOGLE_WORKBOOK_UNAVAILABLE_MESSAGE =
  "Google Sheets를 읽을 수 없습니다. 링크가 있는 모든 사용자가 볼 수 있도록 공개했는지 확인해 주세요.";

function googleSheetRequest(url: string, headers?: HeadersInit) {
  return fetch(url, {
    cache: "no-store",
    headers,
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
}

function decodeHtmlText(value: string) {
  return value
    .replace(/&#x([0-9a-f]+);/giu, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/gu, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&quot;/gu, '"')
    .replace(/&#39;|&apos;/gu, "'")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&amp;/gu, "&");
}

export function parsePublicGoogleSheetNames(html: string) {
  const names = Array.from(
    html.matchAll(
      /<div class="goog-inline-block docs-sheet-tab-caption">([^<]*)<\/div>/gu,
    ),
    (match) => decodeHtmlText(match[1] ?? "").trim(),
  ).filter(Boolean);
  return [...new Set(names)];
}

export async function loadSharedAdSpreadsheetUrl(context: AdPerformanceDashboardContext) {
  if (context.serviceScope !== "bizup") throw new Error("내부광고 대시보드에서 사용할 수 있습니다.");
  const { data, error } = await createAdminClient().from("ad_creative_sources")
    .select("spreadsheet_url").eq("workspace_id", context.workspaceId).maybeSingle();
  if (error) throw new Error("공통 Google 시트 설정을 불러오지 못했습니다.");
  if (!data?.spreadsheet_url) throw new Error("내부광고 목록의 ‘원본 데이터 설정’에서 공통 Google 시트 주소를 먼저 저장해 주세요.");
  return data.spreadsheet_url as string;
}

async function loadPublicGoogleSheetNames(spreadsheetId: string) {
  const response = await googleSheetRequest(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?usp=sharing`);
  if (!response.ok) throw new Error(GOOGLE_WORKBOOK_UNAVAILABLE_MESSAGE);
  const html = await responseBuffer(response, AD_PERFORMANCE_MAX_WORKBOOK_BYTES);
  const names = parsePublicGoogleSheetNames(html.toString("utf8"));
  if (!names.length) throw new Error(GOOGLE_WORKBOOK_UNAVAILABLE_MESSAGE);
  return { names, byteLength: html.byteLength };
}

export async function listGoogleSheetNames(url: string, startDate: string) {
  const spreadsheetId = extractGoogleSpreadsheetId(url);
  try {
    const { names } = await loadPublicGoogleSheetNames(spreadsheetId);
    return { spreadsheetId, names };
  } catch {
    const workbook = await loadGoogleWorkbook(url, startDate);
    return { spreadsheetId, names: workbook.sheets.map(sheet => sheet.name) };
  }
}

type SheetData = { name: string; rows: readonly (readonly unknown[])[]; version?: SourceVersion };
type PreviousSheet = { rows: string[][]; version: SourceVersion };

async function readSheetFile(url: string, maxBytes: number, previous?: PreviousSheet) {
  const conditional = sourceRequestHeaders(url, previous?.version);
  const response = await googleSheetRequest(url, conditional).catch(() => null);
  if (!response) return { status: 503, buffer: null, version: null };
  if (conditional && response.status === 304 && previous) return { status: 200, buffer: null, version: previous.version };
  if (!response.ok || /text\/html/i.test(response.headers.get("content-type") ?? "")) {
    await response.body?.cancel();
    return { status: response.ok ? 400 : response.status, buffer: null, version: null };
  }
  const buffer = await responseBuffer(response, maxBytes);
  const version = sourceVersion(url, response, buffer);
  const unchanged = previous?.version.url === url && previous.version.digest === version.digest;
  return { status: 200, buffer: unchanged ? null : buffer, version };
}

async function loadNamedCsvSheets(spreadsheetId: string, names: string[], byteLength = 0, previous?: PreviousSheet): Promise<SheetData[]> {
  const sheets: SheetData[] = [];
  for (const name of names) {
    const query = new URLSearchParams({ tqx: "out:csv", sheet: name });
    const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?${query}`;
    const { buffer, version } = await readSheetFile(url, AD_PERFORMANCE_MAX_WORKBOOK_BYTES - byteLength, previous);
    if (!version || (!buffer && !previous)) throw new Error(GOOGLE_WORKBOOK_UNAVAILABLE_MESSAGE);
    byteLength += buffer?.byteLength ?? 0;
    const rows = buffer ? parseCsv(buffer.toString("utf8"), { bom: true, relax_column_count: true, skip_empty_lines: false }) as string[][] : previous!.rows;
    sheets.push({ name, rows, version });
  }
  return sheets;
}

export function publicGoogleSheetIds(html: string): Map<string, string> {
  const ids = new Map<string, string>();
  // The lightweight HTML viewer lists exact tab names and gids as JS strings.
  // Decode the string literal without executing anything from the document.
  const pattern = /items\.push\(\{name:\s*("(?:[^"\\]|\\.)*"),\s*pageUrl:\s*"(?:[^"\\]|\\.)*",\s*gid:\s*"(-?\d+)"/gu;
  for (const [, encoded, gid] of html.matchAll(pattern)) {
    try {
      const name: string = JSON.parse(encoded.replace(/\\x([\da-f]{2})/giu, "\\u00$1"));
      ids.set(name.trim(), gid);
    } catch { /* Unrecognized escape: fall back to the workbook's own directory. */ }
  }
  return ids;
}

async function fetchWorkbookSheets(spreadsheetId: string, names?: string[], previous?: PreviousSheet): Promise<SheetData[]> {
  const base = `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
  // Google exports only the requested gid. XLSX preserves typed dates, formula
  // results and full numeric precision, including cells with rounded display formats.
  if (names?.length === 1) {
    const name = names[0];
    const directory = await googleSheetRequest(`${base}/htmlview`).catch(() => null);
    if (directory?.ok) {
      const html = await responseBuffer(directory, AD_PERFORMANCE_MAX_WORKBOOK_BYTES);
      const gid = publicGoogleSheetIds(html.toString("utf8")).get(name);
      if (gid !== undefined) {
        if (previous?.version.url.startsWith(`${base}/gviz/tq?`)) return loadNamedCsvSheets(spreadsheetId, [name], html.byteLength, previous);
        const tab = await readSheetFile(`${base}/export?format=xlsx&gid=${gid}`, AD_PERFORMANCE_MAX_WORKBOOK_BYTES, previous);
        if (tab.version) {
          const rows = tab.buffer ? await readSheet(tab.buffer, name).catch(() => null) : previous?.rows;
          if (rows) return [{ name, rows, version: tab.version }];
        } else if (tab && [401, 403].includes(tab.status)) {
          // Download-protected public workbooks can still serve their public CSV.
          return loadNamedCsvSheets(spreadsheetId, [name], html.byteLength, previous);
        }
      }
    }
  }
  const file = await readSheetFile(`${base}/export?format=xlsx`, AD_PERFORMANCE_MAX_WORKBOOK_BYTES, previous);
  if (file.version) {
    if (!file.buffer && previous && names?.length === 1) return [{ name: names[0], rows: previous.rows, version: file.version }];
    const workbook = file.buffer && await readXlsxFile(file.buffer).catch(() => null);
    if (workbook) return workbook
      .filter(sheet => !names || names.includes(sheet.sheet.trim()))
      .map(sheet => ({ name: sheet.sheet.trim(), rows: sheet.data, version: file.version! }));
  }
  const directory = await loadPublicGoogleSheetNames(spreadsheetId);
  return loadNamedCsvSheets(spreadsheetId, directory.names.filter(name => !names || names.includes(name)), directory.byteLength, previous);
}

// Keep start-day filtering outside this shared read; each dashboard has its own date window.
export async function loadGoogleWorkbookSheets(spreadsheetUrl: string, names: string[]) {
  const selected = [...new Set(names)];
  if (!selected.length) return new Map<string, string[][]>();
  const sheets = await fetchWorkbookSheets(extractGoogleSpreadsheetId(spreadsheetUrl), selected);
  return new Map(sheets.map(sheet => [sheet.name, normalizeAdPerformanceSourceRows(sheet.rows)]));
}

export async function loadGoogleWorkbook(
  spreadsheetUrl: string,
  dashboardStartDate: string,
  selectedName?: string,
  previous?: PreviousSheet,
): Promise<{ spreadsheetId: string; canonicalUrl: string; sheets: GoogleWorkbookSheet[]; version?: SourceVersion }> {
  const spreadsheetId = extractGoogleSpreadsheetId(spreadsheetUrl);
  const raw = await fetchWorkbookSheets(spreadsheetId, selectedName ? [selectedName] : undefined, previous);
  if (!raw.length) throw new Error(selectedName ? "선택한 시트를 원본 문서에서 찾을 수 없습니다." : "선택할 수 있는 시트가 없습니다.");
  return {
    spreadsheetId,
    canonicalUrl: canonicalGoogleSpreadsheetUrl(spreadsheetId),
    version: selectedName ? raw[0].version : undefined,
    sheets: raw.map(sheet => ({ name: sheet.name, rows: filterAdPerformanceSourceRowsBeforeDate(sheet.rows, dashboardStartDate) })),
  };
}

export async function parseAdPerformanceTrackingFile(
  file: File,
  serviceScope: AdPerformanceDashboardContext["serviceScope"] = "bizup",
) {
  const format = trackingFileFormat(file.name);
  if (!format) throw new Error(".xlsx 또는 .csv 파일만 추가할 수 있습니다.");
  if (file.size <= 0 || file.size > AD_PERFORMANCE_MAX_TRACKING_BYTES) {
    throw new Error("15MB 이하의 엑셀 또는 CSV 파일을 선택해 주세요.");
  }
  return parseAdPerformanceTrackingBuffer(
    Buffer.from(await file.arrayBuffer()),
    format,
    serviceScope,
  );
}

function parseTrackingRows(
  rows: readonly (readonly unknown[])[],
  serviceScope: AdPerformanceDashboardContext["serviceScope"],
) {
  const applyList = serviceScope === "external_marketing"
    ? parseMeaningTrackingApplyList(
      rows,
      undefined,
      EXTERNAL_MARKETING_PAID_LANDING_RULES,
    )
    : parseMeaningTrackingApplyList(rows);
  if ((Object.keys(applyList.dailyByDate).length && applyList.matchedRowCount)
    || Object.keys(applyList.applicationCountsByDate ?? {}).length) {
    return applyList;
  }

  const legacy = parseMeaningTrackingSheet(rows);
  return Object.keys(legacy.dailyByDate).length && legacy.matchedRowCount
    ? legacy
    : null;
}

async function parseAdPerformanceTrackingBuffer(
  buffer: Buffer,
  format: TrackingFileFormat,
  serviceScope: AdPerformanceDashboardContext["serviceScope"] = "bizup",
) {
  if (format === "csv") {
    const rows = parseCsv(buffer.toString("utf8"), {
      bom: true,
      relax_column_count: true,
      skip_empty_lines: true,
    }) as string[][];
    const parsed = parseTrackingRows(rows, serviceScope);
    if (parsed) return parsed;
  } else {
    const workbook = await readXlsxFile(buffer);
    const orderedSheets = [
      ...workbook.filter((sheet) => sheet.sheet === MEANING_TRACKING_SHEET_NAME),
      ...workbook.filter((sheet) => sheet.sheet !== MEANING_TRACKING_SHEET_NAME),
    ];
    for (const sheet of orderedSheets) {
      const parsed = parseTrackingRows(sheet.data, serviceScope);
      if (parsed) return parsed;
    }
  }

  throw new Error(
    "신청일·유입경로·진행매체 열에서 유튜브·인스타그램·경로불명 유입 값을 찾지 못했습니다.",
  );
}

export async function refreshAdPerformanceTrackingImport(
  context: AdPerformanceDashboardContext,
  path: string,
) {
  const file = await downloadAdPerformanceTrackingFile(context, path);
  if (file.size <= 0 || file.size > AD_PERFORMANCE_MAX_TRACKING_BYTES) {
    throw new Error("저장된 유입 엑셀 원본의 크기를 확인해 주세요.");
  }
  return {
    ...(await parseAdPerformanceTrackingBuffer(
      Buffer.from(await file.arrayBuffer()),
      trackingFileFormat(path) ?? "xlsx",
      context.serviceScope,
    )),
    sourceStoragePath: path,
  };
}

export async function persistAdPerformanceSheetState(input: {
  context: AdPerformanceDashboardContext;
  actorId: string;
  state: Omit<AdPerformanceSheetState, "version" | "updatedAt">;
  expectedVersion: number;
  manualUpdate?: {
    courseId: string; landingUrl: string; googleLandingUrl: string; rosterVersion: string | null;
    requireOngoing: boolean; applicants?: Applicant[];
  };
}) {
  const metricSnapshot = buildAdPerformanceMetricSnapshot({
    sourceRows: input.state.sourceRows,
    dashboardStartDate: input.context.startDate,
    tracking: input.state.tracking,
    manualInputs: input.state.manualInputs,
  });
  const admin = createAdminClient();
  const guard = input.manualUpdate;
  const rpc = guard?.applicants ? "save_ad_performance_with_applicants"
    : guard ? "save_ad_performance_manual_update" : "save_ad_performance_sheet_state";
  const { data, error } = await admin.rpc(rpc, {
    p_dashboard_id: input.context.dashboardId,
    p_actor_id: input.actorId,
    p_expected_version: input.expectedVersion,
    p_spreadsheet_url: input.state.spreadsheetUrl,
    p_spreadsheet_id: input.state.spreadsheetId,
    p_sheet_name: input.state.sheetName,
    p_source_rows: input.state.sourceRows,
    p_tracking_file_name: input.state.trackingFileName,
    p_tracking_data: input.state.tracking,
    p_manual_inputs: input.state.manualInputs,
    p_metric_snapshot: metricSnapshot,
    ...(guard && {
      p_workspace_id: input.context.workspaceId, p_course_id: guard.courseId, p_start_date: input.context.startDate,
      p_landing_url: guard.landingUrl, p_roster_version: guard.rosterVersion, p_require_ongoing: guard.requireOngoing,
      p_google_landing_url: guard.googleLandingUrl,
      ...(guard.applicants && { p_applicants: guard.applicants }),
    }),
  });
  if (error?.message === "MANUAL_UPDATE_CHANGED") throw new Error("강의 연결 또는 신청자 명단이 변경되었습니다. 업데이트를 다시 눌러 주세요.");
  if (error) throw new Error(`시트 데이터 저장 실패: ${error.message}`);
  invalidateCourseOperationsList();
  return { version: Number(data), metricCount: metricSnapshot.length };
}
