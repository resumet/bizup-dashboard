import { createHash } from "node:crypto";

import readXlsxFile from "read-excel-file/node";

import {
  aggregateMonthlyAnalyses,
  analyzeWorkbook,
  normalizeName,
  type MonthlyAnalysis,
  type WorkbookInput,
} from "@/lib/course-settlements/engine";
import {
  authorizeSettlement,
  loadSettlementState,
  settlementError,
} from "@/lib/course-settlements/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type Context = { params: Promise<{ settlementId: string }> };
type StoredUpload = {
  id: string;
  checksum_sha256: string;
  storage_path: string | null;
  analysis_snapshot: MonthlyAnalysis | null;
  is_active: boolean;
};

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function periodKey(analysis: MonthlyAnalysis) {
  return analysis.periodYear && analysis.periodMonth
    ? `${analysis.periodYear}-${String(analysis.periodMonth).padStart(2, "0")}`
    : analysis.periodLabel;
}

function transactionRowCount(analysis: MonthlyAnalysis) {
  return Math.max(
    1,
    Object.values(analysis.detailsByInstructor).reduce(
      (total, detail) =>
        total + detail.toss.length + detail.cash.length + detail.service.length,
      0,
    ),
  );
}

type Workbook = {
  analysis: MonthlyAnalysis;
  checksum: string;
  path: string;
  bytes?: Buffer;
  libraryVersion?: string;
};

async function saveWorkbooks(
  { admin, workspaceId, settlement }: Awaited<ReturnType<typeof authorizeSettlement>>,
  months: MonthlyAnalysis[], files: Workbook[], removed: string[], userId: string, reason: string,
) {
  const result = months.length ? aggregateMonthlyAnalyses(months) : null;
  const { data, error } = await admin.rpc("save_settlement_workbooks", {
    p_workspace: workspaceId, p_settlement: settlement.id, p_actor: userId, p_version: settlement.latest_version,
    p_removed: removed, p_files: files.map(file => ({
      period: periodKey(file.analysis), path: file.path, checksum: file.checksum, libraryVersion: file.libraryVersion,
      rowCount: transactionRowCount(file.analysis), analysisIndex: result!.monthlyAnalyses.indexOf(file.analysis),
    })), p_result: result, p_reason: reason,
  }).single();
  if (error?.message.includes("WORKBOOK_CHANGED")) throw new Error("선택한 월의 보관 파일이 교체되었습니다. 새로고침 후 다시 선택해 주세요.");
  if (error?.message.includes("SETTLEMENT_CHANGED")) throw new Error("정산 자료가 동시에 변경되었습니다. 새로고침 후 다시 시도해 주세요.");
  if (error || !data) throw new Error(`정산 엑셀 저장 실패: ${error?.code ?? "결과 없음"}`);
  return data as typeof settlement;
}

async function analyze(bytes: Buffer, fileName: string, inputOrder: number) {
  const sheets = (await readXlsxFile(bytes)) as unknown as WorkbookInput["sheets"];
  const analysis = analyzeWorkbook({ fileName, fileSize: bytes.length, inputOrder, sheets });
  if (!analysis.periodYear || !analysis.periodMonth) {
    throw new Error(`${fileName}: 정산 연월을 확인할 수 없습니다. 파일명에 YYYY-MM을 넣어 주세요.`);
  }
  return analysis;
}

export async function POST(request: Request, { params }: Context) {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) {
    return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });
  }

  try {
    const { settlementId } = await params;
    const context = await authorizeSettlement(
      settlementId,
      user.id,
    );
    const { admin, workspaceId, settlement } = context;
    const form = await request.formData();
    const files = form
      .getAll("files")
      .filter((value): value is File => value instanceof File);

    const { data: course } = await admin
      .from("courses")
      .select("id,instructor_name")
      .eq("id", settlement.course_id)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!course) throw new Error("연결된 강의를 찾을 수 없습니다.");
    const targetInstructor = normalizeName(course.instructor_name);
    if (!targetInstructor) throw new Error("강의에 강사명을 먼저 입력해 주세요.");

    const parsed: Workbook[] = [];
    for (const file of files) {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > MAX_FILE_SIZE) {
        throw new Error(`${file.name}: 25 MiB 이하의 .xlsx 파일을 선택해 주세요.`);
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const checksum = createHash("sha256").update(bytes).digest("hex");
      parsed.push({ bytes, checksum, path: `${workspaceId}/monthly/${checksum}.xlsx`,
        analysis: await analyze(bytes, file.name, parsed.length) });
    }
    const versions = form.getAll("libraryVersions");
    if (versions.length) {
      if (!versions.every(v => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v))) throw new Error("보관 파일을 다시 선택해 주세요.");
      const { data, error } = await admin.from("settlement_monthly_workbooks")
        .select("version_id,period,original_filename,storage_path,checksum_sha256")
        .eq("workspace_id", workspaceId).in("version_id", versions);
      if (error || data?.length !== versions.length) throw new Error("선택한 보관 파일이 변경되었습니다. 새로고침 후 다시 선택해 주세요.");
      for (const stored of data) {
        const download = await admin.storage.from("course-settlement-files").download(stored.storage_path);
        if (download.error || !download.data) throw new Error("보관 파일을 불러오지 못했습니다.");
        const bytes = Buffer.from(await download.data.arrayBuffer());
        const analysis = await analyze(bytes, stored.original_filename, parsed.length);
        if (periodKey(analysis) !== stored.period || createHash("sha256").update(bytes).digest("hex") !== stored.checksum_sha256) {
          throw new Error("보관 파일의 내용이 일치하지 않습니다. 해당 월의 엑셀을 다시 등록해 주세요.");
        }
        parsed.push({ analysis, path: stored.storage_path, checksum: stored.checksum_sha256, libraryVersion: stored.version_id });
      }
    }

    const incomingPeriods = parsed.map((item) => periodKey(item.analysis));
    if (new Set(incomingPeriods).size !== incomingPeriods.length) {
      throw new Error("같은 정산 월의 엑셀은 한 번에 하나만 추가할 수 있습니다.");
    }

    const { data: existingData, error: existingError } = await admin
      .from("course_settlement_uploads")
      .select("id,checksum_sha256,storage_path,analysis_snapshot,is_active")
      .eq("settlement_id", settlement.id)
      .eq("source_type", "workbook")
      .eq("is_active", true);
    if (existingError) throw new Error(`기존 정산 엑셀 조회 실패: ${existingError.code}`);
    const existing = (existingData ?? []) as StoredUpload[];
    const activeExisting = existing.filter(
      (upload) => upload.is_active && upload.analysis_snapshot,
    );
    if (!parsed.length && !activeExisting.length) {
      throw new Error("검증할 정산 엑셀을 선택해 주세요.");
    }
    const replacedPeriods = new Set(incomingPeriods);
    const keptAnalyses = activeExisting.flatMap((upload) =>
      upload.analysis_snapshot &&
      !replacedPeriods.has(periodKey(upload.analysis_snapshot))
        ? [upload.analysis_snapshot]
        : [],
    );
    const availableInstructors = [
      ...new Set(
        [...keptAnalyses, ...parsed.map((item) => item.analysis)].flatMap(
          (analysis) =>
            analysis.instructorResults.map((item) => item.instructor),
        ),
      ),
    ];
    if (!availableInstructors.includes(targetInstructor)) {
      throw new Error(
        `강사 '${targetInstructor}'의 정산 내역이 없습니다. 확인된 강사: ${availableInstructors.join(", ") || "없음"}`,
      );
    }
    if (new Set(parsed.map(file => file.checksum)).size !== parsed.length || parsed.some(file =>
      activeExisting.some(old => old.checksum_sha256 === file.checksum && periodKey(old.analysis_snapshot!) !== periodKey(file.analysis)))) {
      throw new Error("동일한 엑셀을 다른 월의 자료로 중복 적용할 수 없습니다.");
    }
    for (const file of parsed) {
      if (!file.bytes) continue;
      const { error } = await admin.storage.from("course-settlement-files").upload(file.path, file.bytes, {
        // The path contains the full content hash, so retries write identical bytes.
        contentType: XLSX_CONTENT_TYPE, upsert: true,
      });
      if (error) throw new Error("정산 엑셀 원본을 보관하지 못했습니다.");
    }
    const replacedIds = activeExisting.filter(row => replacedPeriods.has(periodKey(row.analysis_snapshot!))).map(row => row.id);
    const updatedSettlement = await saveWorkbooks(context, [...keptAnalyses, ...parsed.map(item => item.analysis)],
      parsed, replacedIds, user.id, parsed.length ? "정산 엑셀 추가 또는 교체" : "비용 변경 후 저장된 정산 엑셀 재검증");
    await admin.from("audit_logs").insert({
      workspace_id: workspaceId,
      actor_id: user.id,
      event_type: "course_settlement.workbooks_updated",
      entity_type: "course_settlement",
      entity_id: settlement.id,
      metadata: {
        course_id: course.id,
        files: parsed.map((item) => item.analysis.fileName),
        replaced_count: replacedIds.length,
      },
    });

    return Response.json({
      state: await loadSettlementState(admin, updatedSettlement),
    });
  } catch (error) {
    return settlementError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) {
    return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });
  }

  try {
    const { settlementId } = await params;
    const context = await authorizeSettlement(
      settlementId,
      user.id,
    );
    const { admin, workspaceId, settlement } = context;
    const body = (await request.json()) as { uploadId?: string };
    if (!body.uploadId) throw new Error("삭제할 정산 엑셀을 선택해 주세요.");
    const { data: target } = await admin
      .from("course_settlement_uploads")
      .select("id")
      .eq("id", body.uploadId)
      .eq("settlement_id", settlement.id)
      .eq("source_type", "workbook")
      .eq("is_active", true)
      .maybeSingle();
    if (!target) throw new Error("삭제할 정산 엑셀을 찾을 수 없습니다.");
    const { data: remaining, error: remainingError } = await admin
      .from("course_settlement_uploads")
      .select("analysis_snapshot")
      .eq("settlement_id", settlement.id)
      .eq("source_type", "workbook")
      .eq("is_active", true)
      .neq("id", target.id);
    if (remainingError) throw new Error(`정산 재계산 자료 조회 실패: ${remainingError.code}`);
    const monthlyAnalyses = (remaining ?? []).flatMap((upload) =>
      upload.analysis_snapshot
        ? [upload.analysis_snapshot as MonthlyAnalysis]
        : [],
    );
    const updatedSettlement = await saveWorkbooks(context, monthlyAnalyses, [], [target.id], user.id, "정산 엑셀 제외");
    await admin.from("audit_logs").insert({
      workspace_id: workspaceId,
      actor_id: user.id,
      event_type: "course_settlement.workbook_removed",
      entity_type: "course_settlement",
      entity_id: settlement.id,
      metadata: { upload_id: target.id },
    });
    return Response.json({
      state: await loadSettlementState(admin, updatedSettlement),
    });
  } catch (error) {
    return settlementError(error);
  }
}
