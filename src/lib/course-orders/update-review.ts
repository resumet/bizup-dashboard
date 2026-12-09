import { createHash } from "node:crypto";
import { planAutomaticPaidRosterSync, summarizePaidRosterChanges, type RosterSnapshot } from "./reconcile-roster";
import { toOrderRecord } from "./server";
import type { CourseOrder } from "./types";

type OrderRecord = ReturnType<typeof toOrderRecord>;
const fields = {
  product_name: "주문항목", option_name: "옵션", member_name: "회원명", phone: "전화번호", email: "이메일",
  payment_amount: "주문금액", refund_amount: "환불금액", current_amount: "매출금액", status: "주문상태",
  payment_method: "결제방법", rs: "RS", ad_media: "광고 매체", inflow_type: "유입 구분",
  payment_id: "결제ID", order_id: "주문ID", payment_date: "결제일", refund_date: "환불일", payment_completed_at: "결제완료일시",
} satisfies Record<Exclude<keyof OrderRecord, "record_key">, string>;

function formatField(value: string | number | null | undefined) {
  if (value == null || value === "") return "없음";
  if (typeof value === "number") return value.toLocaleString("ko-KR") + "원";
  return value;
}

type Change = {
  kind: "추가" | "변경" | "제외";
  member: string;
  product: string;
  orderRef: string;
  status: string;
  amount: number;
  changedFields: string[];
};

export function buildCourseOrderUpdateReview(snapshot: RosterSnapshot, rows: CourseOrder[], courseName: string, products: string[]) {
  // paid_roster_snapshot returns the full course_orders rows, including import-only record keys.
  const existing = new Map(snapshot.orders.map(order => [order.record_key, order as typeof order & OrderRecord]));
  const changes: Change[] = [];
  const counts = { 추가: 0, 변경: 0, 제외: 0, 유지: 0 };
  function addChange(kind: Change["kind"], row: OrderRecord, changedFields: string[] = []) {
    counts[kind]++;
    changes.push({ kind, member: row.member_name, product: row.product_name, orderRef: row.order_id || row.payment_id, status: row.status, amount: Number(row.current_amount), changedFields });
  }
  const projected = rows.map(row => {
    const record = toOrderRecord(row);
    const before = existing.get(record.record_key);
    if (before) {
      existing.delete(record.record_key);
      if (record.payment_completed_at === undefined) {
        record.payment_completed_at = before.payment_date === record.payment_date ? before.payment_completed_at ?? null : null;
      }
      const updated = (Object.keys(fields) as (keyof typeof fields)[]).filter(key => (before[key] ?? null) !== (record[key] ?? null));
      if (updated.length) addChange("변경", record, updated.map(key => fields[key] + " " + formatField(before[key]) + " → " + formatField(record[key])));
      else counts.유지++;
    } else {
      addChange("추가", record);
    }
    return { ...record, id: before?.id ?? record.record_key };
  });
  for (const removed of existing.values()) addChange("제외", removed);
  const plan = planAutomaticPaidRosterSync({ ...snapshot, orders: projected, courseName });
  const roster = { ...summarizePaidRosterChanges(plan.changes), reviewRequiredCount: plan.reviewRequiredCount };
  const token = createHash("sha256").update(JSON.stringify([snapshot, projected, courseName, products])).digest("hex");
  return { changes, counts, roster, token };
}
