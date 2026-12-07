import type { CourseOrder, CourseOrderPreview } from "./types";
import { isExcludedVirtualAccountOrder } from "./filter";

export const COURSE_ORDER_HEADERS = [
  "주문항목명", "회원명", "휴대전화번호", "이메일", "결제금액", "환불금액",
  "현 결제금액", "주문상태", "결제방법", "RS", "트래킹 광고 매체", "트래킹 유입 구분",
  "결제ID", "결제일", "환불일",
] as const;
const PAYMENT_DATE_HEADERS = ["결제일", "결제일시", "결제완료일"] as const;
const COMPLETION_HEADERS = ["결제완료일시", "결제일시", "결제완료일", "결제일"] as const;
const text = (value: unknown) => String(value ?? "").trim();
const headerKey = (value: unknown) => text(value).replace(/\s+/gu, "");

export function splitCourseOrderProduct(productName: string) {
  // Prefer a spaced separator so hyphens inside the course name are preserved.
  const spaced = [...productName.matchAll(/\s+-\s+/gu)].at(-1);
  const index = spaced?.index ?? productName.lastIndexOf("-");
  return index < 0
    ? { courseName: productName, optionName: "" }
    : { courseName: productName.slice(0, index).trim(), optionName: productName.slice(index + (spaced?.[0].length ?? 1)).trim() };
}

export function shortestSelectedCourseName(productNames: Iterable<string>) {
  const names = [...productNames].flatMap((product) => product.split(" / ").map((name) =>
    splitCourseOrderProduct(name).courseName.replace(/\s+/gu, " ").trim(),
  )).filter(Boolean);
  return names.sort((a, b) => a.length - b.length || a.localeCompare(b, "ko-KR"))[0] ?? "";
}

function amount(value: unknown, label: string, row: number) {
  const raw = text(value).replace(/,/gu, "").replace(/\s*원$/u, "");
  if (!raw) return 0;
  if (!/^-?\d+(?:\.\d{1,2})?$/u.test(raw) || !Number.isFinite(Number(raw)) || Math.abs(Number(raw)) > 1e12) {
    throw new Error(`${row}행 ${label}이 올바른 금액이 아닙니다.`);
  }
  return Number(raw);
}

function dateValue(value: unknown, label: string, row: number, required: boolean) {
  if (value === null || value === undefined || text(value) === "" || text(value) === "-") {
    if (required) throw new Error(`${row}행 ${label}이 비어 있습니다.`);
    return "";
  }
  const raw = value instanceof Date ? value.toISOString() : text(value);
  const match = raw.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:$|[T\s])/u);
  if (match) {
    const result = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
    const parsed = new Date(`${result}T00:00:00Z`);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(result)) return result;
  }
  throw new Error(`${row}행 ${label}이 올바른 날짜가 아닙니다.`);
}

function readPaymentDateTime(value: unknown, header: string, row: number) {
  const invalid = () => new Error(`${row}행 ${header}이 올바른 결제 날짜 또는 시각이 아닙니다.`);
  // Unformatted numeric cells in standard (1900 date system) workbooks are serial days.
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 61 || value >= 2_958_466) throw invalid();
    value = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86_400) * 1000);
  }
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw invalid();
    // Excel stores a local wall clock. read-excel-file represents its components in UTC.
    const stamp = new Date(Math.round(value.getTime() / 1000) * 1000).toISOString().slice(0, 19);
    const hasTime = header.endsWith("일시") || stamp.slice(11) !== "00:00:00";
    return { date: stamp.slice(0, 10), time: hasTime ? stamp : undefined };
  }
  const raw = text(value);
  if (!raw || raw === "-") return { date: "", time: undefined };
  const match = /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?(?:[T\s]+(?:(오전|오후)\s*)?(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/iu.exec(raw);
  if (!match) throw invalid();
  const [, year, month, day, period, hour, minute, second = "00", zone] = match;
  const date = dateValue(`${year}-${month}-${day}`, header, row, true);
  if (!hour) return { date, time: undefined };
  let hours = Number(hour);
  if (period) {
    if (hours < 1 || hours > 12) throw invalid();
    hours = hours % 12 + (period === "오후" ? 12 : 0);
  }
  if (hours > 23 || Number(minute) > 59 || Number(second) > 59) throw invalid();
  let time = `${date}T${String(hours).padStart(2, "0")}:${minute}:${second}`;
  if (zone) {
    const instant = Date.parse(time + zone);
    if (!Number.isFinite(instant)) throw invalid();
    time = new Date(instant + 9 * 60 * 60 * 1000).toISOString().slice(0, 19);
  }
  return { date: time.slice(0, 10), time };
}

export function parseCourseOrders(matrix: unknown[][]): CourseOrder[] {
  const headerIndex = matrix.findIndex((row) => row.some((cell) => headerKey(cell) === "주문항목명"));
  if (headerIndex < 0) throw new Error("주문항목명 열을 찾지 못했습니다.");
  const headers = matrix[headerIndex].map(headerKey);
  const columns = new Map(headers.map((name, index) => [name, index]));
  for (const [original, alias] of [["결제금액", "주문금액"], ["현 결제금액", "매출금액"]]) {
    const key = headerKey(original);
    const index = columns.get(alias);
    if (!columns.has(key) && index !== undefined) columns.set(key, index);
  }
  const paymentDateHeader = PAYMENT_DATE_HEADERS.find((name) => headers.includes(headerKey(name)));
  const completionHeader = COMPLETION_HEADERS.find((name) => headers.includes(name));
  const missing = COURSE_ORDER_HEADERS.filter((name) => name !== "결제일" && !columns.has(headerKey(name)));
  if (!completionHeader) missing.push("결제일");
  if (missing.length) throw new Error(`필수 열이 없습니다: ${missing.join(", ")}`);
  if (new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length) throw new Error("중복된 열 이름이 있습니다.");
  const get = (row: unknown[], name: string) => row[columns.get(headerKey(name)) ?? -1];
  const getAmount = (row: unknown[], name: string, rowNumber: number) =>
    amount(get(row, name), text(get(matrix[headerIndex], name)), rowNumber);
  const rows = matrix.slice(headerIndex + 1).flatMap((row, index): CourseOrder[] => {
    if (row.every((cell) => !text(cell))) return [];
    const rowNumber = headerIndex + index + 2;
    const productName = text(get(row, "주문항목명"));
    if (!productName) throw new Error(`${rowNumber}행 주문항목명이 비어 있습니다.`);
    const paymentId = text(get(row, "결제ID"));
    const orderId = text(get(row, "주문ID"));
    const isSplitPayment = headerKey(get(row, "결제유형")) === "분할결제";
    const orderNumber = text(get(row, "주문번호"));
    if (isSplitPayment && !orderNumber) throw new Error(`${rowNumber}행 분할결제의 주문번호가 비어 있습니다.`);
    if (!paymentId && !orderId) throw new Error(`${rowNumber}행 결제ID와 주문ID가 모두 비어 있습니다.`);
    const phoneValue = get(row, "휴대전화번호");
    let phone = text(phoneValue).normalize("NFKC").replace(/[^\d+]/gu, "");
    if (typeof phoneValue === "number" && /^10\d{8}$/u.test(phone)) phone = `0${phone}`;
    const status = text(get(row, "주문상태"));
    const completion = readPaymentDateTime(get(row, completionHeader!), completionHeader!, rowNumber);
    const date = paymentDateHeader && paymentDateHeader !== completionHeader
      ? dateValue(get(row, paymentDateHeader), paymentDateHeader, rowNumber, false) || completion.date
      : completion.date;
    const hasCompletionColumn = completionHeader === "결제완료일시";
    const pending = ["입금대기", "입급대기", "결제대기"].includes(headerKey(status));
    if (!date && !hasCompletionColumn && !pending) throw new Error(`${rowNumber}행 결제일이 비어 있습니다.`);
    const paymentCompletedAt = hasCompletionColumn && !completion.date ? "" : completion.time;
    return [{
      productName, optionName: splitCourseOrderProduct(productName).optionName,
      memberName: text(get(row, "회원명")), phone, email: text(get(row, "이메일")),
      paymentAmount: getAmount(row, "결제금액", rowNumber),
      refundAmount: getAmount(row, "환불금액", rowNumber),
      currentAmount: getAmount(row, "현 결제금액", rowNumber),
      status, paymentMethod: text(get(row, "결제방법")),
      rs: text(get(row, "RS")), adMedia: text(get(row, "트래킹 광고 매체")),
      inflowType: text(get(row, "트래킹 유입 구분")), paymentId, orderId,
      ...(isSplitPayment ? { splitOrderNumber: orderNumber } : {}),
      paymentDate: date,
      ...(paymentCompletedAt !== undefined && (hasCompletionColumn || !pending) ? { paymentCompletedAt } : {}),
      refundDate: dateValue(get(row, "환불일"), "환불일", rowNumber, false),
    }];
  });
  if (!rows.length) throw new Error("저장할 주문 데이터가 없습니다.");
  if (rows.length > 10_000) throw new Error("한 번에 최대 10,000건까지 가져올 수 있습니다.");
  return mergeSplitPayments(rows);
}

function mergeSplitPayments(rows: CourseOrder[]): CourseOrder[] {
  const groups = new Map<string, CourseOrder[]>();
  for (const row of rows) {
    if (!row.splitOrderNumber) continue;
    const group = groups.get(row.splitOrderNumber) ?? [];
    group.push(row);
    groups.set(row.splitOrderNumber, group);
  }
  const emitted = new Set<string>();
  return rows.flatMap((row): CourseOrder[] => {
    if (!row.splitOrderNumber) return [row];
    if (emitted.has(row.splitOrderNumber)) return [];
    emitted.add(row.splitOrderNumber);
    const payments = new Map<string, CourseOrder>();
    for (const payment of groups.get(row.splitOrderNumber)!) {
      const key = payment.paymentId || JSON.stringify(payment);
      const previous = payments.get(key);
      if (previous && JSON.stringify(previous) !== JSON.stringify(payment)) {
        throw new Error("같은 분할결제의 결제ID에 서로 다른 정보가 있습니다. 파일에서 해당 결제 내역을 확인해 주세요.");
      }
      payments.set(key, payment);
    }
    const parts = [...payments.values()];
    const latestCompletion = parts.flatMap(part => part.paymentCompletedAt === undefined ? [] : [part.paymentCompletedAt]).sort().at(-1);
    const join = (field: keyof CourseOrder) => [...new Set(parts.map((part) => String(part[field] ?? "")).filter(Boolean))].sort().join(" / ");
    const sum = (field: "paymentAmount" | "refundAmount" | "currentAmount") => {
      const total = parts.reduce((value, part) => value + (isExcludedVirtualAccountOrder(part) ? 0 : Math.round(part[field] * 100)), 0) / 100;
      if (Math.abs(total) > 1e12) throw new Error("분할결제 합산 금액이 저장 가능한 범위를 초과했습니다.");
      return total;
    };
    return [{
      ...row,
      productName: join("productName"), optionName: join("optionName"),
      memberName: join("memberName"), phone: join("phone"), email: join("email"),
      paymentAmount: sum("paymentAmount"), refundAmount: sum("refundAmount"), currentAmount: sum("currentAmount"),
      status: join("status"), paymentMethod: join("paymentMethod"), rs: join("rs"),
      adMedia: join("adMedia"), inflowType: join("inflowType"), paymentId: join("paymentId"), orderId: join("orderId"),
      paymentDate: parts.map((part) => part.paymentDate).sort().at(-1) ?? "",
      ...(latestCompletion !== undefined ? { paymentCompletedAt: latestCompletion } : {}),
      refundDate: parts.map((part) => part.refundDate).sort().at(-1) ?? "",
    }];
  });
}

export function buildCourseOrderPreview(rows: CourseOrder[], courseName: string): CourseOrderPreview {
  const normalize = (value: string) => value.toLocaleLowerCase("ko-KR").replace(/\s+/gu, "");
  const course = normalize(courseName);
  const groups = new Map<string, CourseOrderPreview["products"][number]>();
  for (const row of rows) {
    const group = groups.get(row.productName);
    if (group) group.count++;
    else groups.set(row.productName, {
      name: row.productName, optionName: row.optionName, count: 1,
      suggested: course.length > 0 && normalize(splitCourseOrderProduct(row.productName).courseName).includes(course),
    });
  }
  return { totalCount: rows.length, products: [...groups.values()].sort((a, b) => Number(b.suggested) - Number(a.suggested) || b.count - a.count) };
}

export function courseOrderIdentity(row: CourseOrder) {
  if (row.splitOrderNumber) return JSON.stringify(["split-order", row.splitOrderNumber]);
  return JSON.stringify([row.orderId ? "order" : "payment", row.orderId || row.paymentId, row.productName]);
}

export function selectCourseOrders(rows: CourseOrder[], productNames: string[]) {
  if (!productNames.length) throw new Error("이 강의에 연결할 주문항목을 선택해 주세요.");
  const products = new Set(rows.map((row) => row.productName));
  if (productNames.some((name) => !products.has(name))) throw new Error("파일에 없는 주문항목이 포함되어 있습니다. 파일을 다시 확인해 주세요.");
  const selected = new Set(productNames);
  const unique = new Map<string, CourseOrder>();
  for (const row of rows) {
    if (!selected.has(row.productName)) continue;
    const key = courseOrderIdentity(row);
    const previous = unique.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) {
      throw new Error("같은 주문항목에 서로 다른 결제 정보가 중복되어 있습니다. 파일에서 중복 주문을 확인해 주세요.");
    }
    unique.set(key, row);
  }
  return [...unique.values()];
}
