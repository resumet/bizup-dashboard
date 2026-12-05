import assert from "node:assert/strict";
import test from "node:test";
import type { ReconcileEnrollment, ReconcileOrder, RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import type { Applicant } from "./model";
import { unpaidApplicants } from "./unpaid";

const applicant = (index: number): Applicant => ({
  title: "강의", username: "동명이인", phone: `010-1234-${String(index).padStart(4, "0")}`, email: `user${index}@example.test`,
  appliedAt: null, inflowPath: null, mediaChannel: null, isNewUser: false, createdAt: null, firstInflowFreeCourseTitle: null,
});
const order = (key: string, fields: Partial<ReconcileOrder>): ReconcileOrder => ({
  id: key, record_key: key, member_name: "", phone: "", email: "", option_name: "", status: "결제완료",
  payment_amount: 200, refund_amount: 0, current_amount: 200, payment_date: null, ...fields,
});
const enrollment = (phone: string, values: Record<string, unknown>): ReconcileEnrollment => ({
  id: phone, source_row_number: 1, normalized_phone: phone, normalized_values: values, original_values: {},
  student_id: null, is_extra_participant: false, is_manually_added: true,
});
const snapshot: RosterSnapshot = { courseName: "강의", webinarDate: "2026-12-01", version: 1, jobId: null, orders: [], enrollments: [] };

test("같은 강의에서 결제한 사람을 번호 또는 이메일로 제외하고 미입금·전액환불·동명이인은 남긴다", () => {
  const rows = Array.from({ length: 8 }, (_, i) => applicant(i));
  const paid = { ...snapshot, orders: [
    order("paid", { phone: "+82 10 1234 0000" }),
    order("partial", { status: "부분환불", refund_amount: 50, email: " USER1@example.test " }),
    order("pending", { status: "입금대기", phone: String(rows[2].phone) }),
    order("refunded", { status: "전액환불", refund_amount: 200, phone: String(rows[3].phone) }),
    order("split", { status: "결제완료 / 입금대기", phone: "01012340004 / 01012340005" }),
    order("prior", { payment_date: "2026-10-01", phone: String(rows[6].phone) }),
  ], enrollments: [enrollment(String(rows[3].phone), { orderRecordKey: "refunded" })] };
  assert.deepEqual(unpaidApplicants(rows, paid, ""), [rows[2], rows[3], rows[6], rows[7]]);
});

test("수동 및 대리 결제와 환불 상태를 반영하고, 현재 검색 결과 전체의 순서와 열을 유지한다", () => {
  const rows = Array.from({ length: 150 }, (_, i) => applicant(i));
  rows[149] = { ...rows[149], inflowPath: "유튜브", phone: null, email: null };
  const paid = { ...snapshot, orders: [order("manual-refund", { phone: String(rows[2].phone) })], enrollments: [
    enrollment(String(rows[0].phone), { hasDifferentStudent: true, studentPhone: rows[1].phone }),
    enrollment(String(rows[2].phone), { orderRecordKey: "manual-refund", refundedAt: "2026-12-04" }),
    enrollment(String(rows[3].phone), { refundedAt: "2026-12-04", partialRefunded: true }),
  ] };
  assert.deepEqual(unpaidApplicants(rows, paid, "유튜브"), [rows[149]]);
  assert.deepEqual(unpaidApplicants(rows, paid, ""), [rows[2], ...rows.slice(4)]);
  assert.deepEqual(unpaidApplicants(rows, snapshot, ""), rows);
  assert.deepEqual(unpaidApplicants(rows.slice(0, 2), paid, ""), []);
});

test("환불 요청만 접수된 유료수강생은 미결제자로 내보내지 않는다", () => {
  const row = applicant(0);
  assert.deepEqual(unpaidApplicants([row], {
    ...snapshot, orders: [order("review", { status: "환불 요청" })],
    enrollments: [enrollment(String(row.phone), { orderRecordKey: "review" })],
  }, ""), []);
});
