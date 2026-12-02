/** Pure reconciliation planning. No writes occur until the selected changes are applied. */
import { isPaymentBeforeWebinar, rosterPaymentState } from "./eligibility";
import { isExcludedVirtualAccountOrder } from "./filter";

export type ReconcileOrder = {
  id: string; record_key: string; member_name: string; phone: string; email: string;
  status: string; current_amount: number; refund_amount: number; payment_amount: number; option_name: string;
  payment_date: string | null; refund_date?: string | null; payment_method?: string;
  product_name?: string; order_id?: string; payment_id?: string;
};
export type ReconcileEnrollment = {
  id: string; source_row_number: number; normalized_phone: string | null;
  normalized_values: Record<string, unknown>; original_values: Record<string, unknown>;
  student_id: string | null; is_extra_participant: boolean; is_manually_added: boolean;
};
export type RosterSnapshot = {
  courseName: string; webinarDate: string; jobId: string | null; version: number;
  supersededOrderKeys?: string[];
  orders: ReconcileOrder[]; enrollments: ReconcileEnrollment[];
};
export type RosterChange = {
  id: string; kind: "add" | "update" | "merge" | "remove"; orderId: string | null;
  targetId: string | null; removeIds: string[]; name: string; phone: string;
  reason: string; before: { productName?: string; optionName: string; paymentAmount: number } | null;
  after: { productName?: string; optionName: string; paymentAmount: number };
  exclusionReason?: "refund" | "partial_refund" | "before_webinar" | "missing_order";
};
export type RosterPlan = { changes: RosterChange[]; conflicts: { name: string; reason: string }[]; unchangedCount: number };
export type RosterPreview = RosterPlan & { token: string };
export function summarizePaidRosterChanges(changes: readonly RosterChange[]) {
  return {
    addedCount: changes.filter(change => change.kind === "add").length,
    updatedCount: changes.filter(change => change.kind === "update" || change.kind === "merge").length,
    removedCount: changes.filter(change => change.kind === "remove").length,
    refundedCount: changes.filter(change => change.kind === "remove" && change.exclusionReason === "refund").length,
  };
}
export type AutomaticRosterSyncPlan = {
  changes: RosterChange[];
  reviewRequiredCount: number;
  beforeWebinarExcludedCount: number;
};

const text = (value: unknown) => typeof value === "string" ? value : "";
const normalize = (value: string) => value.normalize("NFKC").replace(/\s/gu, "").toLowerCase();
function phone(value: string) {
  let digits = value.normalize("NFKC").replace(/\D/gu, "").replace(/^(0082|82)/u, "");
  if (digits.startsWith("10")) digits = `0${digits}`;
  return /^01[016789]\d{7,8}$/u.test(digits) ? digits : "";
}
function identity(name: string, number: string, email: string) {
  const contact = phone(number) || normalize(email);
  return contact && normalize(name) ? `${normalize(name)}|${contact}` : "";
}
const paymentState = (order: ReconcileOrder) => rosterPaymentState(order.status, Number(order.payment_amount), Number(order.refund_amount));
const partiallyRefunded = (order: ReconcileOrder) => paymentState(order) === "partial";
const paid = (order: ReconcileOrder) => {
  const state = paymentState(order);
  return state === "paid" || state === "partial";
};
function markedRefunded(order: ReconcileOrder) {
  const state = paymentState(order);
  if (state) return state === "refunded";
  const status = normalize(order.status);
  return Number(order.current_amount) === 0 && !/환불(?:대기|요청|신청|취소)/u.test(status)
    && status.split("/").some(part => ["취소", "결제취소", "주문취소", "입금대기취소"].includes(part));
}
const archiveWithoutEnrollment = (order: ReconcileOrder, webinarDate: string) =>
  paymentState(order) === "refunded" && (order.payment_amount > 0 || order.refund_amount > 0)
  && !isPaymentBeforeWebinar(order.payment_date, webinarDate)
  && !isExcludedVirtualAccountOrder({ status: order.status, paymentMethod: order.payment_method ?? "", refundAmount: Number(order.refund_amount) });
export const isDefaultRosterChange = (change: RosterChange) => change.kind !== "remove"
  || change.exclusionReason === "refund" || change.exclusionReason === "partial_refund";
export const isRosterEligibleOrder = (snapshot: Pick<RosterSnapshot, "webinarDate">, order: ReconcileOrder) =>
  paid(order) && !isPaymentBeforeWebinar(order.payment_date, snapshot.webinarDate);
const amount = (value: unknown) => Number(text(value).replace(/,/gu, "") || value || 0);
function remainingPaymentAmount(order: Pick<ReconcileOrder, "payment_amount" | "refund_amount">) {
  return Math.max(0, Math.round((Number(order.payment_amount) - Number(order.refund_amount)) * 100) / 100);
}

function transactionMatches(row: ReconcileEnrollment, order: ReconcileOrder) {
  const sourceOrderId = text(row.normalized_values.orderSourceId);
  const paymentId = text(row.normalized_values.orderPaymentId) || text(row.normalized_values.paymentId);
  return sourceOrderId && order.order_id
    ? sourceOrderId === order.order_id
    : Boolean(paymentId && order.payment_id && paymentId === order.payment_id);
}

function paymentItemKey(paymentId: unknown, productName: unknown) {
  const id = text(paymentId).trim(), name = text(productName).trim();
  return id && name ? JSON.stringify([id, name]) : "";
}

function archiveMatchesOrder(row: ReconcileEnrollment, order: ReconcileOrder) {
  const values = row.normalized_values;
  return Boolean(text(values.refundedAt)) && !values.partialRefunded
    && values.refundSource === "order_roster_review" && values.orderStatus === order.status
    && values.orderRecordKey === order.record_key && amount(values.refundAmount) === Number(order.refund_amount)
    && amount(values.originalPaymentAmount) === Number(order.payment_amount)
    && (order.product_name === undefined || values.productName === order.product_name)
    && values.optionName === order.option_name
    && (!order.refund_date || text(values.refundedAt).slice(0, 10) === order.refund_date);
}

function hasOwnPurchase(row: ReconcileEnrollment, order: ReconcileOrder, refund: ReconcileOrder | undefined) {
  return Object.hasOwn(row.normalized_values, "orderPaymentId") || Object.hasOwn(row.normalized_values, "orderSourceId")
    || Boolean(refund?.refund_date && order.payment_date && order.payment_date <= refund.refund_date);
}

// A duplicate with its own operator edits needs manual review, never silent deletion.
function duplicateHasEdits(row: ReconcileEnrollment, keep: ReconcileEnrollment, order: ReconcileOrder) {
  const v = row.normalized_values, k = keep.normalized_values;
  if (row.student_id || row.is_extra_participant || row.is_manually_added) return true;
  if (v.groupChatJoined && !k.groupChatJoined) return true;
  if (text(v.memo) && v.memo !== k.memo) return true;
  if (v.hasDifferentStudent && (!k.hasDifferentStudent || v.studentName !== k.studentName || v.studentPhone !== k.studentPhone)) return true;
  if (text(v.refundedAt)) return true;
  return normalize(text(v.customerName)) !== normalize(order.member_name)
    || phone(text(v.phone)) !== phone(order.phone) || normalize(text(v.email)) !== normalize(order.email)
    || (Boolean(text(v.productName)) && v.productName !== order.product_name)
    || text(v.optionName) !== order.option_name || amount(v.paymentAmount) !== remainingPaymentAmount(order);
}

export function planPaidRoster(snapshot: RosterSnapshot, orderIds: string[]): RosterPlan {
  const plan: RosterPlan = { changes: [], conflicts: [], unchangedCount: 0 };
  const ordersByKey = new Map(snapshot.orders.map(o => [o.record_key, o]));
  const orderIdentity = (o: ReconcileOrder) => identity(o.member_name, o.phone, o.email);
  const rowIdentity = (r: ReconcileEnrollment) => {
    // Match the payer of the original order, not the linked actual student's contact.
    const original = ordersByKey.get(text(r.normalized_values.orderRecordKey));
    return original ? orderIdentity(original) : identity(text(r.normalized_values.customerName), r.normalized_phone || text(r.normalized_values.phone), text(r.normalized_values.email));
  };
  const byIdentity = new Map<string, ReconcileEnrollment[]>();
  const byKey = new Map<string, ReconcileEnrollment>();
  const rowsByPaymentItem = new Map<string, ReconcileEnrollment[]>();
  const paymentItemCounts = new Map<string, number>();
  for (const order of snapshot.orders) {
    const item = paymentItemKey(order.payment_id, order.product_name);
    if (item) paymentItemCounts.set(item, (paymentItemCounts.get(item) ?? 0) + 1);
  }
  const activeCounts = new Map<string, number>();
  for (const order of snapshot.orders.filter((item) => isRosterEligibleOrder(snapshot, item))) {
    const person = orderIdentity(order);
    if (person) activeCounts.set(person, (activeCounts.get(person) ?? 0) + 1);
  }
  for (const row of snapshot.enrollments) {
    const key = text(row.normalized_values.orderRecordKey);
    if (key) byKey.set(key, row);
    const item = paymentItemKey(row.normalized_values.orderPaymentId || row.normalized_values.paymentId,
      row.normalized_values.productName || row.original_values["주문항목명"]);
    if (item) rowsByPaymentItem.set(item, [...(rowsByPaymentItem.get(item) ?? []), row]);
    const person = rowIdentity(row);
    if (person) byIdentity.set(person, [...(byIdentity.get(person) ?? []), row]);
  }
  const selected = new Set(orderIds);
  const usedTargets = new Set<string>();
  for (const order of snapshot.orders.filter(o => selected.has(o.id) && isRosterEligibleOrder(snapshot, o))) {
    const person = orderIdentity(order);
    const samePerson = person ? byIdentity.get(person) ?? [] : [];
    const exact = byKey.get(order.record_key);
    const reusable = samePerson.filter(row => {
      if (row.id === exact?.id || row.is_manually_added || row.normalized_values.orderRefundArchiveOnly) return false;
      const source = ordersByKey.get(text(row.normalized_values.orderRecordKey));
      // Current reconciled purchases each own their roster row. Only legacy duplicates
      // created by the old append flow lack both transaction tracking fields.
      if (exact && exact.id !== row.id && hasOwnPurchase(exact, order, source)) return false;
      return Boolean(text(row.normalized_values.refundedAt))
        || Boolean(source && markedRefunded(source));
    });
    let target = exact;
    let removeIds: string[] = [];
    let reason = "같은 주문의 결제항목(주문항목명·옵션명) 또는 결제금액이 변경되었습니다.";
    // Product names are part of the import key. A renamed item therefore loses
    // its old source key; only a unique stable transaction can reconnect it.
    if (!target) {
      const candidates = snapshot.enrollments.filter(row =>
        !row.is_manually_added && !text(row.normalized_values.refundedAt)
        && text(row.normalized_values.orderRecordKey)
        && !ordersByKey.has(text(row.normalized_values.orderRecordKey))
        && transactionMatches(row, order));
      if (candidates.length) {
        const unmatchedOrders = snapshot.orders.filter(candidate => isRosterEligibleOrder(snapshot, candidate)
          && !byKey.has(candidate.record_key) && candidates.some(row => transactionMatches(row, candidate)));
        if (candidates.length !== 1 || unmatchedOrders.length !== 1) {
          for (const candidate of candidates) usedTargets.add(candidate.id);
          plan.conflicts.push({ name: order.member_name, reason: "같은 주문번호·결제ID에 여러 결제항목이 있어 변경할 기존 수강생을 확정할 수 없습니다. 명단을 직접 확인해 주세요." });
          continue;
        }
        target = candidates[0];
        reason = "같은 주문번호·결제ID의 결제항목이 변경되어 기존 수강생의 결제항목과 금액을 갱신합니다.";
      }
    }
    const item = paymentItemKey(order.payment_id, order.product_name);
    const itemRows = rowsByPaymentItem.get(item) ?? [];
    const importedRow = itemRows.find(row => !row.normalized_values.orderRecordKey
      && !row.is_manually_added && !row.is_extra_participant
      && !row.normalized_values.refundedAt && !row.normalized_values.orderRefundArchiveOnly);
    if (importedRow) {
      if (itemRows.length !== 1 || paymentItemCounts.get(item) !== 1 || target || reusable.length) {
        plan.conflicts.push({ name: order.member_name, reason: "결제ID와 주문항목명으로 하나의 주문과 명단 행을 확정할 수 없습니다. 기존 연결을 확인해 주세요." });
        continue;
      }
      target = importedRow;
      reason = "결제ID와 주문항목명이 일치하는 기존 수강생을 주문에 연결합니다.";
    }
    if (reusable.length) {
      if (reusable.length !== 1 || activeCounts.get(person) !== 1) {
        plan.conflicts.push({ name: order.member_name, reason: "같은 결제자의 환불·결제 주문이 여러 건이라 연결할 기존 수강생을 확정할 수 없습니다. 명단에서 직접 확인해 주세요." });
        continue;
      }
      target = reusable[0];
      reason = text(target.normalized_values.refundedAt)
        ? "환불자 목록에 보관된 결제자가 다시 결제하여, 기존 수강생의 참여 이력과 정보를 유지한 채 활성 명단으로 복원합니다."
        : "같은 결제자(이름·연락처)의 기존 주문이 취소·전액환불되고 새 주문이 결제완료되어, 기존 수강생의 금액과 옵션을 갱신합니다.";
      if (exact && exact.id !== target.id) {
        if (duplicateHasEdits(exact, target, order)) {
          plan.conflicts.push({ name: order.member_name, reason: "재결제로 추가된 중복 명단에도 별도로 수정한 정보가 있어 자동으로 합칠 수 없습니다. 두 명단의 참여 이력과 수강생 정보를 확인해 주세요." });
          continue;
        }
        removeIds = [exact.id];
        reason += " 재결제로 추가된 중복 1건을 정리하고 환불 전부터 있던 명단의 참여 이력과 연결 수강생 정보를 유지합니다.";
      }
    } else if (!target && samePerson.length) {
      // Missing old source orders and manual rows cannot safely be assumed to be a repurchase.
      const uncertain = samePerson.some(row => !ordersByKey.has(text(row.normalized_values.orderRecordKey)));
      if (uncertain) {
        plan.conflicts.push({ name: order.member_name, reason: "같은 이름·연락처의 기존 수강생이 있지만 원래 주문의 환불 여부를 확인할 수 없습니다. 중복 추가를 보류했습니다." });
        continue;
      }
    }
    if (target && usedTargets.has(target.id)) {
      plan.conflicts.push({ name: order.member_name, reason: "여러 주문이 같은 수강생에 연결되어 자동 반영을 보류했습니다." });
      continue;
    }
    if (target) usedTargets.add(target.id);
    const before = target ? {
      ...(typeof order.product_name === "string" ? { productName: text(target.normalized_values.productName) || text(target.original_values["주문항목명"]) } : {}),
      optionName: text(target.normalized_values.optionName), paymentAmount: amount(target.normalized_values.paymentAmount),
    } : null;
    const after = {
      ...(typeof order.product_name === "string" ? { productName: order.product_name } : {}),
      optionName: order.option_name, paymentAmount: partiallyRefunded(order)
        ? remainingPaymentAmount(order)
        : Number(order.payment_amount),
    };
    if (target && !text(target.normalized_values.refundedAt) && !removeIds.length && target.normalized_values.orderRecordKey === order.record_key
      && before!.productName === after.productName && before!.optionName === after.optionName && before!.paymentAmount === after.paymentAmount
      && Boolean(target.normalized_values.partialRefunded) === partiallyRefunded(order)
      && (!partiallyRefunded(order) || (amount(target.normalized_values.refundAmount) === Number(order.refund_amount)
        && amount(target.normalized_values.originalPaymentAmount) === Number(order.payment_amount)))) {
      plan.unchangedCount++;
      continue;
    }
    plan.changes.push({
      id: order.id, orderId: order.id, targetId: target?.id ?? null, removeIds,
      kind: removeIds.length ? "merge" : target ? "update" : "add",
      name: target ? text(target.normalized_values.customerName) : order.member_name,
      phone: target ? target.normalized_phone ?? "" : phone(order.phone),
      reason: target
        ? reason
        : partiallyRefunded(order)
          ? "부분환불 후 남은 매출이 있는 주문을 부분환불자 명단에 추가합니다."
          : "결제완료된 신규 주문을 유료수강생 명단에 추가합니다.",
      before,
      after,
    });
  }
  const mergedIds = new Set(plan.changes.flatMap(change => change.removeIds));
  const refunds = snapshot.orders.filter(markedRefunded);
  const representedRefunds = new Set<string>();
  for (const row of snapshot.enrollments) {
    const key = text(row.normalized_values.orderRecordKey);
    if (!key || row.is_manually_added || usedTargets.has(row.id) || mergedIds.has(row.id)) continue;
    let source = ordersByKey.get(key);
    if (!source && !row.is_extra_participant) {
      const candidates = refunds.filter(order => !byKey.has(order.record_key) && transactionMatches(row, order));
      for (const candidate of candidates) representedRefunds.add(candidate.id);
      if (candidates.length) {
        const matches = snapshot.enrollments.filter(entry => !entry.is_manually_added && !entry.is_extra_participant
          && !ordersByKey.has(text(entry.normalized_values.orderRecordKey)) && candidates.some(order => transactionMatches(entry, order)));
        if (candidates.length !== 1 || matches.length !== 1) {
          plan.conflicts.push({ name: text(row.normalized_values.customerName), reason: "환불 주문번호·결제ID가 여러 항목과 일치합니다. 기존 수강생을 확인해 주세요." });
          continue;
        }
        source = candidates[0];
      }
    }
    const refunded = source && markedRefunded(source);
    const beforeWebinar = source && isPaymentBeforeWebinar(source.payment_date, snapshot.webinarDate);
    if (source && !refunded && !beforeWebinar) continue;
    if (text(row.normalized_values.refundedAt)
      && (!source || paymentState(source) !== "refunded" || archiveMatchesOrder(row, source))) continue;
    // A repurchase or ambiguous matching must be resolved before removing the old entry.
    const person = rowIdentity(row);
    if ((activeCounts.get(person) ?? 0) > 0 && (!refunded || snapshot.orders.some(order => {
      if (!isRosterEligibleOrder(snapshot, order) || orderIdentity(order) !== person) return false;
      const ownRow = byKey.get(order.record_key);
      return !ownRow || !hasOwnPurchase(ownRow, order, source);
    }))) continue;
    const before = { optionName: text(row.normalized_values.optionName), paymentAmount: amount(row.normalized_values.paymentAmount) };
    plan.changes.push({
      id: row.id, kind: "remove", orderId: source?.id ?? null, targetId: row.id, removeIds: [],
      name: text(row.normalized_values.customerName), phone: row.normalized_phone ?? "",
      exclusionReason: beforeWebinar && !refunded
        ? "before_webinar"
        : source ? "refund" : "missing_order",
      reason: beforeWebinar && !refunded
        ? `결제일 ${source!.payment_date}이 웨비나일 ${snapshot.webinarDate}보다 이전입니다. 승인하면 현재 결제자 명단에서 제외합니다.`
        : source ? `주문상태가 '${source.status}'이고 현 결제금액은 ${Number(source.current_amount).toLocaleString("ko-KR")}원입니다. 승인하면 현재 명단에서 제외하고 환불자 목록에 보관합니다.`
        : "연결된 주문이 최신 주문내역에서 없어졌습니다. 취소·환불 여부를 확인하고 승인하면 현재 명단에서 제외하여 환불자 목록에 보관합니다.",
      before, after: before,
    });
  }
  const superseded = new Set(snapshot.supersededOrderKeys);
  for (const order of refunds) {
    if (byKey.has(order.record_key) || representedRefunds.has(order.id) || !archiveWithoutEnrollment(order, snapshot.webinarDate)) continue;
    if (superseded.has(order.record_key)) continue;
    plan.changes.push({
      id: order.id, kind: "remove", orderId: order.id, targetId: null, removeIds: [], name: order.member_name, phone: phone(order.phone),
      exclusionReason: "refund", reason: "전액 환불된 주문을 환불자 명단에 기록합니다.", before: null,
      after: { productName: order.product_name, optionName: order.option_name, paymentAmount: Number(order.payment_amount) },
    });
  }
  return plan;
}

/**
 * Plans the safe subset applied immediately after an order workbook refresh.
 * New payers still require the existing manual roster approval flow. Missing
 * source orders are also left for review because absence alone does not prove a
 * cancellation or full refund.
 */
export function planAutomaticPaidRosterSync(
  snapshot: RosterSnapshot,
): AutomaticRosterSyncPlan {
  const activeOrderIds = snapshot.orders
    .filter((order) => isRosterEligibleOrder(snapshot, order))
    .map((order) => order.id);
  const plan = planPaidRoster(snapshot, activeOrderIds);
  let skippedRemovalCount = 0;
  const changes = plan.changes.filter((change) => {
    if (change.kind === "add") return false;
    if (change.kind !== "remove") return true;
    if (change.exclusionReason === "refund" || change.exclusionReason === "before_webinar") return true;
    skippedRemovalCount++;
    return false;
  });
  return {
    changes,
    reviewRequiredCount: plan.conflicts.length + skippedRemovalCount,
    beforeWebinarExcludedCount: snapshot.orders.filter((order) => paid(order)
      && isPaymentBeforeWebinar(order.payment_date, snapshot.webinarDate)).length,
  };
}
