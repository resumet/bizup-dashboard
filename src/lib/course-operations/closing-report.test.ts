import assert from "node:assert/strict";
import test from "node:test";
import type { ReconcileOrder, RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { topPaidApplicationDays } from "./closing-report";

function order(id: number, phone = `0101234${String(id).padStart(4, "0")}`, email = `user${id}@example.test`): ReconcileOrder {
  return {
    id: String(id), record_key: String(id), member_name: "", phone, email, option_name: "",
    status: "결제완료", payment_amount: 10000, refund_amount: 0, current_amount: 10000, payment_date: null,
  };
}

function snapshot(orders: ReconcileOrder[]): RosterSnapshot {
  return { courseName: "", webinarDate: "", jobId: null, version: 0, orders, enrollments: [] };
}

function application(appliedAt: string, phone = "", email = "") {
  return { appliedAt, phone, email };
}

test("한국 시간 최초 신청일별 실인원으로 순위를 매기고 동률이면 이른 날짜부터 3일만 반환한다", () => {
  const payers = Array.from({ length: 6 }, (_, index) => order(index + 1));
  const payments = snapshot([...payers, { ...payers[0], id: "repeat", record_key: "repeat" }]);
  const applicants = [
    application("2026-12-08", payers[0].phone),
    application("2026-12-03T15:10:00Z", "+82 10-1234-0001"),
    application("2026-12-07", "", " USER1@EXAMPLE.TEST "),
    application("2026-12-04 00:01:00", payers[1].phone),
    application("2026-12-01", payers[2].phone),
    application("2026-12-01", payers[3].phone),
    application("2026-12-05", payers[4].phone),
    application("2026-12-06", payers[5].phone),
    application("날짜 미상", payers[5].phone),
    application("2026-12-01", "01011112222"),
  ];
  assert.deepEqual(topPaidApplicationDays(applicants, payments), [
    { day: "2026-12-01", count: 2 }, { day: "2026-12-04", count: 2 }, { day: "2026-12-05", count: 1 },
  ]);
});

test("전화번호가 다른 두 결제자의 공용 이메일은 단독 매칭에 쓰지 않고 이메일로만 확인된 결제자는 한 번 집계한다", () => {
  const one = order(1), two = order(2);
  const payments = snapshot([one, { ...two, email: one.email }, order(3, "", "solo@example.test")]);
  assert.deepEqual(topPaidApplicationDays([
    application("2026-12-01", "", one.email),
    application("2026-12-02", one.phone, one.email),
    application("2026-12-02", two.phone, one.email),
    application("2026-12-03", "", "solo@example.test"),
    application("2026-12-04", "01011112222", " SOLO@example.test "),
  ], payments), [{ day: "2026-12-02", count: 2 }, { day: "2026-12-03", count: 1 }]);
});

test("결제자와 일치하는 유효한 신청일이 없으면 빈 순위를 반환한다", () => {
  const payer = order(1);
  assert.deepEqual(topPaidApplicationDays([application("", payer.phone), application("2026-12-03")], snapshot([payer])), []);
});

test("같은 주문에서 확인한 여러 연락처와 반복 결제 기록은 한 결제자의 최초 신청일로 합친다", () => {
  const payments = snapshot([
    order(1, "01011110001 / 01011110002", "new@example.test"),
    order(2, "01011110002", "old@example.test"),
    order(3, "", "old@example.test / alias@example.test"),
  ]);
  assert.deepEqual(topPaidApplicationDays([
    application("2026-12-03", "01011110001"),
    application("2026-12-02", "01011110002"),
    application("2026-12-01", "", "alias@example.test"),
    application("2026-12-04", "", "new@example.test"),
  ], payments), [{ day: "2026-12-01", count: 1 }]);
});
