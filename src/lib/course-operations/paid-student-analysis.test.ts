import assert from "node:assert/strict";
import test from "node:test";
import type { ReconcileEnrollment, ReconcileOrder, RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { courseStudentEntries, createStudentAnalysis } from "./paid-student-analysis";

const snapshot: RosterSnapshot = { courseName: "강의", webinarDate: "", jobId: "job", version: 1, orders: [], enrollments: [] };
function enrollment(id: string, phone: string, values: Record<string, unknown>): ReconcileEnrollment {
  return { id, normalized_phone: phone, normalized_values: { customerName: "김수강", ...values }, original_values: {},
    source_row_number: 1, student_id: null, is_manually_added: true, is_extra_participant: false };
}
function order(id: string, phone: string, overrides: Partial<ReconcileOrder> = {}): ReconcileOrder {
  return { id, record_key: id, member_name: "김수강", phone, email: "", option_name: "", status: "결제완료",
    payment_amount: 100_000, current_amount: 100_000, refund_amount: 0, payment_date: null, ...overrides };
}

test("기수별 신청·수강·결제 이력을 합치고 주문과 명단 중복, 전액 및 부분 환불을 처리한다", () => {
  const phone = "01011112222";
  const analysis = createStudentAnalysis([
    ...courseStudentEntries("a", { ...snapshot,
      orders: [order("1", phone), order("2", phone, { status: "부분환불", refund_amount: 20_000 })],
      enrollments: [enrollment("a1", phone, { orderRecordKey: "1", paymentAmount: 100_000 })] }),
    ...courseStudentEntries("b", { ...snapshot, enrollments: [enrollment("b1", "+82 10 1111 2222", { paymentAmount: "10,000" })] }),
    ...courseStudentEntries("c", { ...snapshot, orders: [order("3", phone, { status: "전액환불", refund_amount: 100_000 })],
      enrollments: [enrollment("c1", phone, { refundedAt: "2026-12-01", paymentAmount: 100_000 })] }),
  ]);
  analysis.addApplications("a", [{ phone, email: null }, { phone: "010-1111-2222", email: null }]);
  analysis.addApplications("d", [{ phone, email: null }, { phone: "01099999999", email: null }]);
  const rows = analysis.rows();
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].applied, ["a", "d"]);
  assert.deepEqual(rows[0].enrolled, ["a", "b"]);
  assert.deepEqual(rows[0].paid, [{ courseId: "a", amount: 180_000 }, { courseId: "b", amount: 10_000 }]);
  assert.equal(rows[0].amount, 190_000);
});

test("대신 수강과 추가 참여자는 원결제자와 구분하고 연락처 없는 수동 결제는 한 번만 센다", () => {
  const rows = createStudentAnalysis(courseStudentEntries("a", { ...snapshot, enrollments: [
    enrollment("1", "01011112222", { hasDifferentStudent: true, studentName: "대신", studentPhone: "01022223333", paymentAmount: "900" }),
    { ...enrollment("2", "01033334444", { paymentAmount: "900" }), is_extra_participant: true },
    enrollment("3", "", { paymentAmount: "30" }),
  ] })).rows();
  assert.equal(rows.length, 4);
  assert.equal(rows.find(row => row.name === "대신")?.paid.length, 0);
  assert.equal(rows.find(row => row.phone === "01011112222")?.enrolled.length, 0);
  assert.equal(rows.reduce((sum, student) => sum + student.amount, 0), 930);
});

test("동명이인과 공용 이메일은 병합하지 않고 고유 이메일만 신청자와 연결한다", () => {
  const email = "shared@example.test";
  const analysis = createStudentAnalysis(courseStudentEntries("a", { ...snapshot, orders: [
    order("1", "01011112222", { email }), order("2", "01033334444", { email }),
    order("3", "", { email: "One@Example.test" }),
  ] }));
  analysis.addApplications("b", [{ phone: "", email }, { phone: "", email: " one@example.test " }]);
  analysis.addApplications("c", [
    { phone: "01044445555", email: "one@example.test" }, { phone: "01055556666", email: "one@example.test" },
  ]);
  assert.equal(analysis.rows().length, 3);
  assert.deepEqual(analysis.rows().filter(row => row.applied.length).map(row => row.email), ["one@example.test"]);
  assert.deepEqual(analysis.rows().find(row => row.email === "one@example.test")?.applied, ["b"]);
});
