import assert from "node:assert/strict";
import test from "node:test";
import {
  loadCourseOrders,
  readCourseOrderUpload,
  saveCourseOrders,
  syncPaidRosterAfterOrderImport,
  toOrderRecord,
} from "./server";
import { buildCourseOrderUpdateReview } from "./update-review";
import type { CourseOrder } from "./types";
import { COURSE_ORDER_HEADERS, parseCourseOrders } from "./parse";

test("조회는 1,000건 제한을 넘어 모든 페이지를 읽고 저장 필드를 복원한다", async () => {
  const values: Record<string, unknown> = {
    주문항목명: "강의 - 옵션", 회원명: "회원", 휴대전화번호: "01012345678", 이메일: "test@example.com",
    결제금액: 1000, 환불금액: 100, "현 결제금액": 900, 주문상태: "부분환불", 결제방법: "카드",
    RS: "rs", "트래킹 광고 매체": "검색", "트래킹 유입 구분": "광고", 결제ID: "p1", 결제일: "2026-09-10", 환불일: "2026-09-12",
  };
  const [row] = parseCourseOrders([[...COURSE_ORDER_HEADERS], COURSE_ORDER_HEADERS.map((key) => values[key])]);
  const records = Array.from({ length: 1001 }, (_,index) => ({
    ...toOrderRecord(row), id: String(index), updated_at: "2026-09-12T00:00:00Z",
    payment_completed_at: null as string | null,
  }));
  // The latest payment is on the second DB page and was imported before the earlier payment.
  records[1000].payment_completed_at = "2026-09-10T19:30:12";
  records[999].payment_completed_at = "2026-09-10T19:30:11";
  records[999].updated_at = "2026-09-13T00:00:00Z";
  records[998].payment_date = "2026-09-11";
  const ranges: number[][] = [];
  const admin = {
    from: (table: string) => ({ select: () => ({ eq: (key: string, courseId: string) => {
      assert.equal(key, "course_id"); assert.equal(courseId, "course-1");
      return { order: () => ({
        range: async (start: number, end: number) => { ranges.push([start, end]); return { data: records.slice(start, end + 1), error: null }; },
        limit: async () => {
          assert.equal(table, "course_order_imports");
          return { data: [{ id: "import", file_name: "orders.xlsx", row_count: 1001, created_at: "2026-09-12T00:00:00Z" }], error: null };
        },
      }) };
    } }) }),
  } as unknown as Parameters<typeof loadCourseOrders>[0];
  const result = await loadCourseOrders(admin, "course-1");
  assert.deepEqual(ranges, [[0, 999], [1000, 1999]]);
  assert.equal(result.orders.length, 1001);
  assert.deepEqual(result.orders.slice(0, 3).map((item) => item.id), ["1000", "999", "998"]);
  assert.equal(result.orders[0].paymentCompletedAt, "2026-09-10T19:30:12");
  assert.deepEqual(result.orders.find((item) => item.id === "0"), { ...row, id: "0", updatedAt: "2026-09-12T00:00:00Z" });
  assert.deepEqual(result.imports[0], { id: "import", fileName: "orders.xlsx", rowCount: 1001, createdAt: "2026-09-12T00:00:00Z" });
  assert.equal(result.webinarDate, "");
});

test("업로드 API는 확장자·크기·손상된 엑셀을 검증한다", async () => {
  for (const [name, bytes, message] of [
    ["orders.csv", new Uint8Array(10), /xlsx 파일/],
    ["orders.xlsx", new Uint8Array(0), /4MB 이하/],
    ["orders.xlsx", new Uint8Array(4 * 1024 * 1024 + 1), /4MB 이하/],
    ["orders.xlsx", new Uint8Array([1,2,3]), /파일을 읽지 못했습니다/],
  ] as const) {
    const form = new FormData(); form.set("file", new File([bytes], name));
    await assert.rejects(readCourseOrderUpload(form), message);
  }
});

test("새 주문 파일로 교체할 때 저장과 이전 주문 정리를 하나의 트랜잭션에 요청한다", async () => {
  const calls: unknown[] = [];
  const admin = {
    rpc: async (name: string, input: unknown) => {
      calls.push(["rpc", name, input]);
      return { data: "00000000-0000-4000-8000-000000000099", error: null };
    },
  } as unknown as Parameters<typeof saveCourseOrders>[0];
  const order: CourseOrder = {
    productName: "강의 - 기본반", optionName: "기본반", memberName: "수강생",
    phone: "01012345678", email: "student@example.com", paymentAmount: 1000,
    refundAmount: 0, currentAmount: 1000, status: "결제완료", paymentMethod: "카드",
    rs: "", adMedia: "", inflowType: "", paymentId: "payment", paymentDate: "2026-09-20", refundDate: "", orderId: "order",
  };

  await saveCourseOrders(admin, "00000000-0000-4000-8000-000000000001", "user", "orders.xlsx", [order], { expected: [], products: [order.productName], courseName: "강의" });

  assert.deepEqual(calls, [["rpc", "replace_matched_course_orders", {
    p_expected_products: [], p_products: [order.productName], p_course_name: "강의",
    p_course_id: "00000000-0000-4000-8000-000000000001", p_actor_id: "user",
    p_file_name: "orders.xlsx", p_rows: [toOrderRecord(order)],
  }]]);
});

test("주문 저장 후 기존 유료수강생의 명시적 전액환불을 자동 제외한다", async () => {
  const calls: Array<{ name: string; input: Record<string, unknown> }> = [];
  const snapshot = {
    courseName: "강의",
    webinarDate: "2026-09-20",
    jobId: "00000000-0000-4000-8000-000000000010",
    version: 2,
    orders: [{
      id: "00000000-0000-4000-8000-000000000020",
      record_key: "refunded-order",
      member_name: "수강생",
      phone: "01012345678",
      email: "student@example.com",
      status: "전액환불",
      current_amount: 0,
      refund_amount: 120000,
      payment_amount: 120000,
      option_name: "기본반",
      payment_date: "2026-09-21",
    }],
    enrollments: [{
      id: "00000000-0000-4000-8000-000000000030",
      source_row_number: 2,
      normalized_phone: "01012345678",
      normalized_values: {
        customerName: "수강생",
        phone: "01012345678",
        email: "student@example.com",
        orderRecordKey: "refunded-order",
        optionName: "기본반",
        paymentAmount: "120000",
      },
      original_values: {},
      student_id: null,
      is_extra_participant: false,
      is_manually_added: false,
    }],
  };
  const admin = {
    rpc: async (name: string, input: Record<string, unknown>) => {
      calls.push({ name, input });
      return name === "paid_roster_snapshot"
        ? { data: snapshot, error: null }
        : { data: snapshot.jobId, error: null };
    },
  } as unknown as Parameters<typeof syncPaidRosterAfterOrderImport>[0];

  const result = await syncPaidRosterAfterOrderImport(
    admin,
    "00000000-0000-4000-8000-000000000001",
    "00000000-0000-4000-8000-000000000002",
  );

  assert.deepEqual(result, {
    addedCount: 0,
    updatedCount: 0,
    removedCount: 1,
    refundedCount: 1,
    reviewRequiredCount: 0,
    beforeWebinarExcludedCount: 0,
  });
  assert.equal(calls[1]?.name, "apply_paid_roster_review");
  assert.deepEqual(calls[1]?.input.p_changes, [{
    kind: "remove",
    orderId: "00000000-0000-4000-8000-000000000020",
    targetId: "00000000-0000-4000-8000-000000000030",
    removeIds: [],
  }]);
});

test("업데이트 미리보기는 실제 교체 키로 신규·변경·제외·유지를 구분하고 이전 완료 시각을 보존한다", () => {
  const base: CourseOrder = {
    productName: "강의", optionName: "", memberName: "회원", phone: "", email: "", paymentAmount: 12000,
    refundAmount: 0, currentAmount: 12000, status: "결제완료", paymentMethod: "카드",
    rs: "", adMedia: "", inflowType: "", paymentId: "p1", paymentDate: "2026-12-01", refundDate: "", orderId: "",
  };
  const split = { ...base, splitOrderNumber: "split", paymentId: "p2 / p3" };
  const changed = { ...base, currentAmount: 7000, refundAmount: 5000, status: "부분환불" };
  const previous = [base, split, { ...base, paymentId: "removed" }].map((row, index) => ({
    ...toOrderRecord(row), id: String(index), payment_completed_at: "2026-12-01T12:00:00",
  }));
  const state = { courseName: "강의", webinarDate: "2026-11-30", jobId: null, version: 0, orders: previous, enrollments: [] };
  const next = [changed, split, { ...base, paymentId: "new" }];
  const review = buildCourseOrderUpdateReview(state, next, "강의", ["강의"]);
  assert.deepEqual(review.counts, { 추가: 1, 변경: 1, 제외: 1, 유지: 1 });
  assert.ok(review.changes[0].changedFields.includes("매출금액 12,000원 → 7,000원"));
  assert.equal(review.changes[2].orderRef, "removed");
  assert.deepEqual(review, buildCourseOrderUpdateReview(state, next, "강의", ["강의"]));
  assert.notEqual(review.token, buildCourseOrderUpdateReview({ ...state, version: 1 }, next, "강의", ["강의"]).token);
});
