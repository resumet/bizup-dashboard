import type { SavedCourseOrder } from "./types";
import { isPaymentBeforeWebinar, rosterPaymentState } from "./eligibility";

export type OrderStudent = {
  orderId: string;
  name: string;
  phone: string;
  email: string;
  optionName: string;
  inflowType: string;
  amount: number;
  paymentMethod?: string;
  rs?: string;
  paymentId?: string;
  memo?: string;
  originalPayerName?: string;
  originalPayerPhone?: string;
  alternateStudentName?: string;
  alternateStudentPhone?: string;
};

export function normalizeOrderStudentPhone(value: string) {
  const raw = value.normalize("NFKC").trim();
  if (!/^[+\d\s().-]+$/u.test(raw)) return "";
  let digits = raw.replace(/\D/gu, "");
  if (digits.startsWith("0082")) digits = digits.slice(4);
  else if (digits.startsWith("82")) digits = digits.slice(2);
  if (/^10\d{8}$/u.test(digits)) digits = `0${digits}`;
  return /^010\d{8}$/u.test(digits) ? digits : "";
}

export function formatOrderStudentPhone(value: string) {
  return normalizeOrderStudentPhone(value).replace(/^(010)(\d{4})(\d{4})$/u, "$1-$2-$3") || value.trim() || "—";
}

export function formatCourseOrderPhones(value: string) {
  return value.split(" / ").map(formatOrderStudentPhone).join(" / ");
}

export function maskOrderStudentPhone(value: string) {
  const raw = value.normalize("NFKC").trim();
  if (/^010-\*{4}-\d{4}$/u.test(raw)) return raw;
  const phone = normalizeOrderStudentPhone(value);
  return phone ? `${phone.slice(0, 3)}-****-${phone.slice(-4)}` : raw ? "****" : "—";
}

export function maskOrderStudentEmail(value: string) {
  const email = value.normalize("NFKC").trim();
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return email ? "****" : "—";
  return `${"*".repeat(Array.from(email.slice(0, at)).length)}${email.slice(at)}`;
}

export function maskOrderStudentName(value: string) {
  const name = value.normalize("NFKC").trim();
  const characters = Array.from(name);
  if (!characters.length) return "—";
  if (characters.length === 1) return "*";
  if (characters.length === 2) return `${characters[0]}*`;
  return `${characters[0]}${"*".repeat(characters.length - 2)}${characters.at(-1)}`;
}

function publicStudentMemo(student: OrderStudent, masked: boolean) {
  const parts = [student.memo?.trim() ?? ""];
  const originalPayerName = student.originalPayerName?.trim() ?? "";
  const originalPayerPhone = student.originalPayerPhone?.trim() ?? "";
  const alternateName = student.alternateStudentName?.trim() ?? "";
  const alternatePhone = student.alternateStudentPhone?.trim() ?? "";
  if (alternateName || alternatePhone) {
    const payerName = originalPayerName
      ? masked ? maskOrderStudentName(originalPayerName) : originalPayerName
      : "";
    const payerPhone = originalPayerPhone
      ? masked ? maskOrderStudentPhone(originalPayerPhone) : formatOrderStudentPhone(originalPayerPhone)
      : "";
    const name = alternateName
      ? masked ? maskOrderStudentName(alternateName) : alternateName
      : "";
    const phone = alternatePhone
      ? masked ? maskOrderStudentPhone(alternatePhone) : formatOrderStudentPhone(alternatePhone)
      : "";
    if (payerName || payerPhone) {
      parts.push(`원결제자: ${[payerName, payerPhone].filter(Boolean).join(" / ")}`);
    }
    parts.push(`대신 수강: ${[name, phone].filter(Boolean).join(" / ")}`);
  }
  return parts.filter(Boolean).join(" · ");
}

export function maskOrderStudentsForPublic(students: OrderStudent[], masked = true) {
  return students.map((student) => ({
    orderId: student.orderId,
    optionName: student.optionName,
    inflowType: student.inflowType,
    amount: student.amount,
    paymentMethod: student.paymentMethod ?? "",
    name: masked ? maskOrderStudentName(student.name) : student.name,
    phone: masked ? maskOrderStudentPhone(student.phone) : formatOrderStudentPhone(student.phone),
    email: masked ? maskOrderStudentEmail(student.email) : student.email,
    memo: publicStudentMemo(student, masked),
  }));
}

function csvCell(value: string | number) {
  let text = String(value);
  if (/^[=+\-@]/u.test(text.trimStart())) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function createOrderStudentCsv(students: OrderStudent[], masked = true, sourceLabel = "트래킹 유입구분") {
  const headers = ["번호", "이름", "전화번호", "이메일", "옵션명", sourceLabel, "결제금액", "결제방법", "비고"];
  const rows = students.map((student, index) => [
    index + 1,
    masked ? maskOrderStudentName(student.name) : student.name,
    masked ? maskOrderStudentPhone(student.phone) : student.phone,
    masked ? maskOrderStudentEmail(student.email) : student.email,
    student.optionName,
    student.inflowType,
    student.amount,
    student.paymentMethod ?? "",
    student.memo ?? "",
  ]);
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

export function summarizeOrderStudents(students: OrderStudent[]) {
  const personKey = (student: OrderStudent) => {
    const phone = normalizeOrderStudentPhone(student.phone);
    return phone ? `phone:${phone}` : student.email.trim() ? `email:${student.email.trim().toLowerCase()}` : `order:${student.orderId}`;
  };
  const totalCents = students.reduce((sum, student) => sum + Math.round(student.amount * 100), 0);
  const groups = new Map<string, { people: Set<string>; count: number; cents: number }>();
  const inflowGroups = new Map<string, { people: Set<string>; count: number }>();
  for (const student of students) {
    const group = groups.get(student.optionName) ?? { people: new Set<string>(), count: 0, cents: 0 };
    group.people.add(personKey(student)); group.count++; group.cents += Math.round(student.amount * 100);
    groups.set(student.optionName, group);
    const inflowGroup = inflowGroups.get(student.inflowType) ?? { people: new Set<string>(), count: 0 };
    inflowGroup.people.add(personKey(student)); inflowGroup.count++;
    inflowGroups.set(student.inflowType, inflowGroup);
  }
  return {
    people: new Set(students.map(personKey)).size, count: students.length, amount: totalCents / 100,
    options: [...groups].map(([optionName, group]) => ({
      optionName, people: group.people.size, count: group.count, amount: group.cents / 100,
      contribution: totalCents > 0 ? group.cents / totalCents * 100 : null,
    })).sort((a, b) => b.amount - a.amount || a.optionName.localeCompare(b.optionName, "ko-KR")),
    inflowTypes: [...inflowGroups].map(([inflowType, group]) => ({
      inflowType, people: group.people.size, count: group.count,
    })).sort((a, b) => b.people - a.people || a.inflowType.localeCompare(b.inflowType, "ko-KR")),
  };
}

export function isCashPaymentMethod(paymentMethod?: string) {
  return (paymentMethod ?? "")
    .normalize("NFKC")
    .split("/")
    .some((method) => ["현금결제", "현금입금"].includes(method.trim()));
}

export function summarizeCashPayments(students: OrderStudent[]) {
  const cashPayments = students.filter((student) => isCashPaymentMethod(student.paymentMethod));
  return {
    count: cashPayments.length,
    amount: cashPayments.reduce((sum, student) => sum + Math.round(student.amount * 100), 0) / 100,
  };
}

export function isCompletedCourseOrder(order: Pick<SavedCourseOrder, "status">) {
  return order.status.normalize("NFKC").replace(/\s/gu, "") === "결제완료";
}

export function isPartiallyRefundedCourseOrder(
  order: Pick<SavedCourseOrder, "status" | "paymentAmount" | "refundAmount">,
) {
  return rosterPaymentState(order.status, order.paymentAmount, order.refundAmount) === "partial";
}

export function courseOrderRevenueAmount(
  order: Pick<SavedCourseOrder, "paymentAmount" | "refundAmount">,
) {
  return Math.max(0, Math.round((order.paymentAmount - order.refundAmount) * 100) / 100);
}

export function isPaidCourseOrder(
  order: Pick<SavedCourseOrder, "status" | "paymentAmount" | "refundAmount">,
) {
  const state = rosterPaymentState(order.status, order.paymentAmount, order.refundAmount);
  return state === "paid" || state === "partial";
}

export function countCompletedOrdersBeforeWebinar(orders: SavedCourseOrder[], webinarDate: string) {
  return orders.filter((order) => isPaidCourseOrder(order)
    && isPaymentBeforeWebinar(order.paymentDate, webinarDate)).length;
}

export function createOrderStudentRoster(orders: SavedCourseOrder[], webinarDate = ""): OrderStudent[] {
  return orders
    .filter((order) => isPaidCourseOrder(order)
      && !isPaymentBeforeWebinar(order.paymentDate, webinarDate))
    .map((order) => ({
      orderId: order.id,
      name: order.memberName,
      phone: order.phone,
      email: order.email,
      optionName: order.optionName,
      inflowType: order.inflowType,
      amount: isPartiallyRefundedCourseOrder(order)
        ? courseOrderRevenueAmount(order)
        : order.paymentAmount,
      paymentMethod: order.paymentMethod,
      rs: order.rs,
      paymentId: order.paymentId,
    }));
}
