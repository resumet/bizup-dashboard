import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { planAutomaticPaidRosterSync, summarizePaidRosterChanges, type RosterSnapshot } from "./reconcile-roster";
import { CourseOrderError, toOrderRecord } from "./server";
import type { CourseOrder } from "./types";

type Admin = ReturnType<typeof createAdminClient>;
type ErpRecord = ReturnType<typeof toOrderRecord>;
type ImportInput = {
  courseId: string;
  userId: string;
  requestId: string;
  fileName: string;
  rows: CourseOrder[];
  products: string[];
  expectedProducts: string[];
  snapshot: RosterSnapshot;
};

function paymentIds(text: string | undefined) {
  return (text ?? "").split(" / ").filter(Boolean);
}

function projectRecords(snapshot: RosterSnapshot, rows: CourseOrder[], records: ErpRecord[]): RosterSnapshot {
  const merged = new Map(snapshot.orders.map(order => [order.record_key, order]));
  const incoming = new Set(records.map(record => record.record_key));
  const retainedPaymentIds = new Set<string>();
  const retainedOrderIds = new Set<string>();
  for (const order of snapshot.orders) {
    if (incoming.has(order.record_key)) continue;
    for (const id of paymentIds(order.payment_id)) retainedPaymentIds.add(id);
    for (const id of paymentIds(order.order_id)) retainedOrderIds.add(id);
  }
  records.forEach((record, index) => {
    const before = merged.get(record.record_key);
    const currentIds = new Set(paymentIds(record.payment_id));
    const currentOrderIds = new Set(paymentIds(record.order_id));
    if (before && rows[index].splitOrderNumber && (paymentIds(before.payment_id).some(id => !currentIds.has(id))
      || paymentIds(before.order_id).some(id => !currentOrderIds.has(id)))) {
      throw new CourseOrderError("기존 분할결제의 일부 결제 내역이 조회 기간에서 빠졌습니다. 모든 회차가 포함되도록 기간을 넓혀 주세요.", 409);
    }
    if (!before && ([...currentIds].some(id => retainedPaymentIds.has(id))
      || [...currentOrderIds].some(id => retainedOrderIds.has(id)))) {
      throw new CourseOrderError("기존 주문과 결제 식별자가 같지만 상품명이 다릅니다. 중복 반영을 방지하기 위해 해당 상품을 함께 확인해 주세요.", 409);
    }
    merged.set(record.record_key, { ...before, ...record, id: before?.id ?? record.record_key });
  });
  return { ...snapshot, orders: [...merged.values()] };
}

/** Preview a date-scoped upsert; receipts outside the ERP result stay in place. */
export function projectErpOrders(snapshot: RosterSnapshot, rows: CourseOrder[]) {
  return projectRecords(snapshot, rows, rows.map(toOrderRecord));
}

function prepareRoster(snapshot: RosterSnapshot, rows: CourseOrder[]) {
  const records = rows.map(toOrderRecord);
  const keys = new Set(records.map(record => record.record_key));
  const projected = projectRecords(snapshot, rows, records);
  const keyById = new Map(projected.orders.filter(order => keys.has(order.record_key)).map(order => [order.id, order.record_key]));
  const plan = planAutomaticPaidRosterSync(projected);
  const changes = plan.changes.filter(change => change.orderId !== null && keyById.has(change.orderId));
  return { records, keyById, plan: { ...plan, changes } };
}

export function planErpRoster(snapshot: RosterSnapshot, rows: CourseOrder[]) {
  return prepareRoster(snapshot, rows).plan;
}

export async function applyErpOrderImport(admin: Admin, input: ImportInput) {
  const { records, keyById, plan } = prepareRoster(input.snapshot, input.rows);
  const { data, error } = await admin.rpc("apply_erp_order_import", {
    p_course_id: input.courseId, p_actor_id: input.userId, p_request_id: input.requestId,
    p_file_name: input.fileName, p_rows: records, p_snapshot: input.snapshot,
    p_expected_products: input.expectedProducts, p_products: [...new Set(input.products)],
    p_changes: plan.changes.map(({ kind, orderId, targetId, removeIds }) => ({ kind, recordKey: keyById.get(orderId!), targetId, removeIds })),
  });
  if (error?.code === "02000") throw new CourseOrderError("변경된 주문과 수강생이 없습니다.", 409);
  if (error?.code === "40001" || error?.code === "23505") {
    throw new CourseOrderError("이미 처리한 요청이거나 주문·수강생 정보가 변경되었습니다. 다시 조회해 주세요.", 409);
  }
  if (error || typeof data !== "string") throw new CourseOrderError("ERP 주문과 수강생 명단을 저장하지 못했습니다.", 500);
  return { importId: data, paidRosterSync: {
    ...summarizePaidRosterChanges(plan.changes), reviewRequiredCount: plan.reviewRequiredCount,
    beforeWebinarExcludedCount: plan.beforeWebinarExcludedCount,
  } };
}

export async function getErpRecovery(admin: Admin, courseId: string) {
  const { data, error } = await admin.from("erp_order_recovery").select("import_id,created_at,file_name,selected_products").eq("course_id", courseId).maybeSingle();
  if (error) throw new CourseOrderError("ERP 복원 정보를 확인하지 못했습니다.", 500);
  return data ? { importId: String(data.import_id), createdAt: String(data.created_at),
    fileName: String(data.file_name), products: data.selected_products as string[] } : null;
}

export async function restoreErpOrderImport(admin: Admin, courseId: string, userId: string, importId: string) {
  const { error } = await admin.rpc("restore_erp_order_import", { p_course_id: courseId, p_actor_id: userId, p_import_id: importId });
  if (error?.code === "40001") throw new CourseOrderError("ERP 반영 후 데이터가 변경되었거나 복원 대상이 바뀌었습니다. 현재 주문과 수강생 명단을 확인해 주세요.", 409);
  if (error) throw new CourseOrderError("ERP 반영 전 상태로 복원하지 못했습니다.", 500);
}
