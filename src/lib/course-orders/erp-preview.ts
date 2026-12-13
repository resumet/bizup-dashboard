import "server-only";
import { createHash } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";
import { planErpRoster } from "./erp-recovery";
import { summarizePaidRosterChanges, type RosterSnapshot } from "./reconcile-roster";
import { CourseOrderError, toOrderRecord } from "./server";
import type { CourseOrder } from "./types";
import { buildCourseOrderUpdateReview } from "./update-review";

type Admin = ReturnType<typeof createAdminClient>;
type Instructor = { instructor_name: string; instructor_nickname: string };
type StoredPreview = Instructor & { expected_products: string[]; file_name: string; rows: CourseOrder[] };

export function checkErpDates(startDate: unknown, endDate: unknown) {
  function valid(value: unknown): value is string {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  if (!valid(startDate) || !valid(endDate) || startDate > endDate) {
    throw new CourseOrderError("결제완료일시의 시작일과 종료일을 확인해 주세요.");
  }
  return { startDate, endDate };
}

export function checkErpId(value: unknown): string {
  if (typeof value !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) {
    throw new CourseOrderError("ERP 가져오기 정보를 다시 확인해 주세요.");
  }
  return value;
}

export function checkErpProducts(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 10000 ||
      !value.every((item): item is string => typeof item === "string" && !!item.trim())) {
    throw new CourseOrderError("이 강의에 반영할 ERP 주문항목을 선택해 주세요.");
  }
  return [...new Set(value)];
}

export async function storeErpPreview(admin: Admin, courseId: string, actorId: string, preview: StoredPreview) {
  const { data, error } = await admin.from("erp_order_previews")
    .insert({ course_id: courseId, actor_id: actorId, ...preview }).select("id").single();
  if (error || !data) throw new CourseOrderError("ERP 미리보기를 준비하지 못했습니다. 다시 시도해 주세요.", 500);
  return data.id as string;
}

export async function loadErpPreview(admin: Admin, courseId: string, actorId: string, id: string) {
  const { data, error } = await admin.from("erp_order_previews")
    .select("file_name,expected_products,instructor_name,instructor_nickname,rows")
    .eq("id", id).eq("course_id", courseId).eq("actor_id", actorId)
    .gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw new CourseOrderError("ERP 미리보기를 불러오지 못했습니다.", 500);
  if (!data) throw new CourseOrderError("ERP 미리보기가 만료되었습니다. 다시 조회해 주세요.", 410);
  return data as StoredPreview;
}

export function reviewErpOrders(snapshot: RosterSnapshot, rows: CourseOrder[], products: string[]) {
  // ERP exports only contain a date range. Only compare the incoming keys as order changes.
  const keys = new Set(rows.map(row => toOrderRecord(row).record_key));
  const affected = snapshot.orders.filter(order => keys.has(order.record_key));
  const review = buildCourseOrderUpdateReview({ ...snapshot, orders: affected, enrollments: [] }, rows, snapshot.courseName, products);
  const plan = planErpRoster(snapshot, rows);
  const token = createHash("sha256").update(JSON.stringify([snapshot, review.token, products])).digest("hex");
  return { ...review, token, roster: { ...summarizePaidRosterChanges(plan.changes), reviewRequiredCount: plan.reviewRequiredCount } };
}
