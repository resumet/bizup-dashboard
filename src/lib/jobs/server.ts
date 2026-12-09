import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { StandardField } from "@/lib/import/contract";
import type { RosterRow } from "./types";
import { refundDate } from "./refund";

export async function loadJobEnrollmentRows(
  supabase: SupabaseClient,
  jobId: string,
  version: number,
  includeRefunded = false,
  paidCourseId?: string,
) {
  const rows: RosterRow[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase
      .from("job_enrollments")
      .select(
        "id,source_row_number,normalized_phone,normalized_values,is_duplicate,is_extra_participant,is_manually_added",
      )
      .eq("job_id", jobId)
      .eq("version", version)
      .order("source_row_number")
      .range(start, start + 999);
    if (error) throw new Error(`상세 명단 조회 실패: ${error.code}`);
    rows.push(
      ...(data ?? []).map((row) => {
        const normalizedValues = row.normalized_values as Record<
          string,
          unknown
        > | null;
        return {
          id: row.id,
          sourceRowNumber: row.source_row_number,
          normalizedPhone: row.normalized_phone ?? "",
          isDuplicate: row.is_duplicate,
          groupChatJoined: normalizedValues?.groupChatJoined === true,
          isExtraParticipant: row.is_extra_participant === true,
          isManuallyAdded: row.is_manually_added === true,
          memo:
            typeof normalizedValues?.memo === "string"
              ? normalizedValues.memo
              : "",
          values: row.normalized_values as Record<StandardField, string>,
        };
      }),
    );
    if ((data?.length ?? 0) < 1000) break;
  }
  const visibleRows = includeRefunded ? rows : rows.filter((row) => !refundDate(row.values));
  if (paidCourseId && visibleRows.some(row => row.values.orderRecordKey)) {
    // The record key is unique within a course, including orders from the same payer.
    const dates = new Map<string, string>();
    for (let start = 0; ; start += 1000) {
      const { data, error } = await supabase.from("course_orders")
        .select("record_key,payment_completed_at,payment_date").eq("course_id", paidCourseId)
        .or("payment_completed_at.not.is.null,payment_date.not.is.null")
        .order("record_key").range(start, start + 999);
      if (error) throw new Error(`주문 결제일시 조회 실패: ${error.code}`);
      for (const order of data ?? []) {
        const date = order.payment_completed_at ?? order.payment_date;
        if (date) dates.set(order.record_key, date);
      }
      if ((data?.length ?? 0) < 1000) break;
    }
    for (const row of visibleRows) {
      const paymentCompletedAt = dates.get(row.values.orderRecordKey ?? "");
      if (paymentCompletedAt) row.paymentCompletedAt = paymentCompletedAt;
    }
  }
  return visibleRows;
}

export async function loadJobRoster(supabase: SupabaseClient, jobId: string) {
  const { data: job, error: jobError } = await supabase
    .from("course_jobs")
    .select("id,workspace_id,name,course_id,default_course_name,latest_version,is_order_roster")
    .eq("id", jobId)
    .maybeSingle();
  if (jobError || !job) throw new Error("작업을 찾을 수 없거나 접근 권한이 없습니다.");

  const rows = await loadJobEnrollmentRows(
    supabase,
    jobId,
    job.latest_version,
  );
  return { job, rows };
}
