import type { CourseOrder, CourseOrderFilters } from "./types";
import { courseOrderRevenueAmount, isPaidCourseOrder, normalizeOrderStudentPhone } from "./student-roster";

export function isExcludedVirtualAccountOrder(order: Pick<CourseOrder, "status" | "paymentMethod" | "refundAmount">) {
  const tokens = (value: string) => value.normalize("NFKC").split("/").map(part => part.replace(/\s/gu, ""));
  return tokens(order.paymentMethod).every(method => method === "가상계좌") &&
    tokens(order.status).every(status => ["입금대기", "입급대기"].includes(status) || (status === "전액환불" && order.refundAmount === 0));
}

export function isAwaitingDeposit(order: Pick<CourseOrder, "status">) {
  // Split payments can combine statuses, e.g. "결제완료 / 입금대기".
  return order.status.normalize("NFKC").split("/").some((status) => status.replace(/\s/gu, "") === "입금대기");
}

export function hasActualPayment(order: Pick<CourseOrder, "status" | "paymentAmount" | "refundAmount" | "currentAmount">) {
  if (courseOrderRevenueAmount(order) <= 0) return false;
  if (isPaidCourseOrder(order)) return true;
  // A split order can have a settled installment while another still awaits deposit.
  const parts = order.status.normalize("NFKC").replace(/\s/gu, "").split("/");
  return order.currentAmount > 0 && parts.includes("결제완료")
    && parts.every(part => part === "결제완료" || part === "입금대기");
}

export function filterCourseOrders<T extends CourseOrder>(rows: T[], filters: CourseOrderFilters): T[] {
  const keyword = filters.keyword.trim().toLocaleLowerCase("ko-KR");
  const phoneQuery = keyword.normalize("NFKC");
  const phoneDigits = /^[+\d\s().-]+$/u.test(phoneQuery)
    ? normalizeOrderStudentPhone(phoneQuery) || phoneQuery.replace(/\D/gu, "")
    : "";
  const inRange = (value: number, min: string, max: string) =>
    (!min || value >= Number(min)) && (!max || value <= Number(max));
  return rows.filter((row) => {
    const refunded = row.refundAmount !== 0 || Boolean(row.refundDate);
    return (!keyword || [row.productName, row.optionName, row.memberName, row.phone, row.email, row.paymentId, row.orderId, row.rs, row.status, row.paymentMethod, row.adMedia, row.inflowType]
      .some((value) => value.toLocaleLowerCase("ko-KR").includes(keyword))
      || (phoneDigits && row.phone.split(" / ").some(phone => normalizeOrderStudentPhone(phone).includes(phoneDigits)))) &&
      Object.entries(filters.categories).every(([key, value]) => value === undefined || row[key as keyof CourseOrder] === value) &&
      (filters.refund === "all" || (filters.refund === "refunded" ? refunded : !refunded)) &&
      (!filters.refundFrom || (Boolean(row.refundDate) && row.refundDate >= filters.refundFrom)) &&
      (!filters.refundTo || (Boolean(row.refundDate) && row.refundDate <= filters.refundTo)) &&
      inRange(row.paymentAmount, filters.paymentMin, filters.paymentMax) &&
      inRange(row.refundAmount, filters.refundMin, filters.refundMax) &&
      inRange(row.currentAmount, filters.currentMin, filters.currentMax);
  });
}

export function summarizeCourseOrders(rows: CourseOrder[]) {
  return rows.reduce((sum, row) => ({
    count: sum.count + 1,
    paymentAmount: sum.paymentAmount + (isExcludedVirtualAccountOrder(row) ? 0 : row.paymentAmount),
    refundAmount: sum.refundAmount + (isExcludedVirtualAccountOrder(row) ? 0 : row.refundAmount),
    currentAmount: sum.currentAmount + (isExcludedVirtualAccountOrder(row) ? 0 : row.currentAmount),
  }), { count: 0, paymentAmount: 0, refundAmount: 0, currentAmount: 0 });
}

export function summarizeCourseOrderOverview(rows: Pick<CourseOrder, "status" | "currentAmount" | "paymentAmount" | "refundAmount">[]) {
  const summary = { count: rows.length, completedCount: 0, partialRefundCount: 0, awaitingDepositCount: 0, refundedCount: 0,
    currentAmount: 0, partialRefundCurrentAmount: 0, totalRevenueAmount: 0,
    awaitingDepositAmount: 0, refundAmount: 0 };
  // Sum in cents so decimal amounts do not accumulate floating-point error.
  for (const row of rows) {
    const statuses = row.status.normalize("NFKC").split("/").map((status) => status.replace(/\s/gu, ""));
    if (statuses.length === 1 && statuses[0] === "결제완료") {
      summary.completedCount += 1;
      summary.currentAmount += Math.round(row.currentAmount * 100);
    }
    const partiallyRefunded = statuses.includes("부분환불") && row.paymentAmount > row.refundAmount;
    if (partiallyRefunded) {
      summary.partialRefundCount += 1;
      summary.partialRefundCurrentAmount += Math.round((row.paymentAmount - row.refundAmount) * 100);
    }
    if (isAwaitingDeposit(row)) {
      summary.awaitingDepositCount += 1;
      summary.awaitingDepositAmount += Math.round(row.paymentAmount * 100);
    }
    if (statuses.some((status) => ["환불", "환불완료", "전액환불"].includes(status))
      || (row.paymentAmount > 0 && row.refundAmount >= row.paymentAmount)) {
      summary.refundedCount += 1;
    }
    summary.refundAmount += Math.round(row.refundAmount * 100);
  }
  summary.totalRevenueAmount = (summary.currentAmount + summary.partialRefundCurrentAmount) / 100;
  summary.currentAmount /= 100;
  summary.partialRefundCurrentAmount /= 100;
  summary.awaitingDepositAmount /= 100;
  summary.refundAmount /= 100;
  return summary;
}
