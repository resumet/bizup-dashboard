import { isPaymentBeforeWebinar } from "@/lib/course-orders/eligibility";
import { hasActualPayment, isAwaitingDeposit } from "@/lib/course-orders/filter";
import { courseOrderRevenueAmount, isPartiallyRefundedCourseOrder } from "@/lib/course-orders/student-roster";
import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { normalizePhoneForStorage } from "@/lib/import/roster";
import { refundAmount, refundDate, refundFraction } from "@/lib/jobs/refund";
import { filterApplicants, formatApplicantDateTime, type Applicant } from "./model";

export function applicantPhoneKey(value: unknown) {
  const raw = String(value ?? "").normalize("NFKC").trim();
  if (!/^[+\d\s().-]+$/u.test(raw)) return "";
  const digits = raw.replace(/\D/gu, "").replace(/^(?:0082|82)0?/u, "0");
  const phone = normalizePhoneForStorage(digits) ?? "";
  return /^\d{8,15}$/u.test(phone) ? phone : "";
}

export function applicantEmailKey(value: unknown) {
  const email = String(value ?? "").trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email) ? email : "";
}

export type PaidApplicantContacts = { phones: Set<string>; emails: Set<string> };

function contactKeys(phone: unknown, email: unknown) {
  return {
    phones: String(phone ?? "").split(" / ").map(applicantPhoneKey).filter(Boolean),
    emails: String(email ?? "").split(" / ").map(applicantEmailKey).filter(Boolean),
  };
}

function activePaymentRecords(snapshot: RosterSnapshot) {
  const inactiveKeys = new Set(snapshot.supersededOrderKeys);
  const activeEnrollments = snapshot.enrollments.filter(row => {
    const values = row.normalized_values;
    if (!refundDate(values) || values.partialRefunded === true || values.refundSource === "partial_refund") return true;
    if (typeof values.orderRecordKey === "string") inactiveKeys.add(values.orderRecordKey);
    return false;
  });
  const orders = snapshot.orders.filter(order => {
    if (inactiveKeys.has(order.record_key)) return false;
    // A pending refund does not revoke an existing paid enrollment.
    if (/환불(?:대기|요청|신청|취소)/u.test(order.status.normalize("NFKC").replace(/\s/gu, ""))) return false;
    if (isPaymentBeforeWebinar(order.payment_date, snapshot.webinarDate) || !hasActualPayment({
      status: order.status, paymentAmount: order.payment_amount, refundAmount: order.refund_amount, currentAmount: order.current_amount,
    })) {
      inactiveKeys.add(order.record_key);
      return false;
    }
    return true;
  });
  const enrollments = activeEnrollments.filter(row => {
    const key = row.normalized_values.orderRecordKey;
    return typeof key !== "string" || !inactiveKeys.has(key);
  });
  return { orders, enrollments };
}

function applyRefundApplication(values: Record<string, unknown>): Record<string, unknown> {
  const fraction = refundFraction(values);
  if (!fraction || !refundDate(values)) return values;
  // Order reconciliation stores the net amount. A manual refund stores the gross and refund separately.
  if (fraction === "100%") return { ...values, partialRefunded: false, refundSource: "" };
  const refund = refundAmount(values);
  const gross = Number(values.refundPaymentAmount ?? NaN);
  if (refund === null || !Number.isFinite(gross) || gross <= 0) return values;
  const remaining = courseOrderRevenueAmount({ paymentAmount: gross, refundAmount: refund });
  return { ...values, paymentAmount: remaining, partialRefunded: remaining > 0, refundSource: "" };
}

function closingPaymentSnapshot(snapshot: RosterSnapshot): RosterSnapshot {
  function paymentItemKey(id: unknown, product: unknown) {
    const paymentId = typeof id === "string" ? id.trim() : "";
    const name = typeof product === "string" ? product.trim() : "";
    return paymentId && name ? JSON.stringify([paymentId, name]) : "";
  }
  const keysByItem = new Map<string, string | null>();
  for (const order of snapshot.orders) {
    const item = paymentItemKey(order.payment_id, order.product_name);
    if (!item) continue;
    const previous = keysByItem.get(item);
    keysByItem.set(item, previous === undefined || previous === order.record_key ? order.record_key : null);
  }
  const enrollments = snapshot.enrollments.filter(row => !row.is_extra_participant).map(row => {
    const values = applyRefundApplication(row.normalized_values);
    // Older paid rosters imported from Excel can predate the saved orderRecordKey.
    if (!values.orderRecordKey) {
      const item = paymentItemKey(values.orderPaymentId || values.paymentId, values.productName || row.original_values["주문항목명"]);
      const orderRecordKey = keysByItem.get(item);
      if (orderRecordKey) return { ...row, normalized_values: { ...values, orderRecordKey } };
    }
    return values === row.normalized_values ? row : { ...row, normalized_values: values };
  });
  return { ...snapshot, enrollments };
}

export function coursePayerContacts(snapshot: RosterSnapshot) {
  return coursePaymentRecords(snapshot).map(record => record.contact);
}

export function coursePaymentRecords(snapshot: RosterSnapshot) {
  const { orders, enrollments } = activePaymentRecords(closingPaymentSnapshot(snapshot));
  const byOrder = new Map(orders.map(order => {
    const amounts = { status: order.status, paymentAmount: order.payment_amount, refundAmount: order.refund_amount };
    // The worksheet can report zero current amount on a partial refund. For split deposits,
    // only the current amount has been received, even when a larger payment was ordered.
    let revenue = Math.max(0, order.current_amount);
    if (isPartiallyRefundedCourseOrder(amounts)) {
      const remaining = courseOrderRevenueAmount(amounts);
      revenue = isAwaitingDeposit(order) && revenue > 0 ? Math.min(remaining, revenue) : remaining;
    }
    return [order.record_key, { ...contactKeys(order.phone, order.email), name: order.member_name.trim(), day: formatApplicantDateTime(order.payment_completed_at || order.payment_date).slice(0, 10), revenue }];
  }));
  const contacts = [...byOrder.values()];
  const enrollmentByPayment = new Map<typeof contacts[number], string>();
  for (const row of enrollments) {
    const values = row.normalized_values;
    const orderKey = typeof values.orderRecordKey === "string" ? values.orderRecordKey : "";
    const linked = byOrder.get(orderKey);
    const payer = contactKeys(row.normalized_phone || values.phone, values.email);
    const amountText = String(values.paymentAmount ?? "").trim().replace(/,/gu, "");
    const amount = amountText ? Number(amountText) : NaN;
    const rosterDate = values.paymentCompletedAt || values.paymentDate || row.original_values["결제완료일시"] || row.original_values["결제일"];
    const day = typeof rosterDate === "string" ? formatApplicantDateTime(rosterDate).slice(0, 10) : "";
    if (linked) {
      enrollmentByPayment.set(linked, row.id);
      linked.day ||= day;
      linked.name ||= String(values.customerName ?? "").trim();
      for (const number of payer.phones) if (!linked.phones.includes(number)) linked.phones.push(number);
      for (const address of payer.emails) if (!linked.emails.includes(address)) linked.emails.push(address);
      // The roster's paymentAmount is the remaining revenue after a partial refund.
      if ((values.partialRefunded === true || values.refundSource === "partial_refund") && Number.isFinite(amount) && amount >= 0) {
        linked.revenue = Math.min(linked.revenue, amount);
      }
    } else if (Number.isFinite(amount) && amount > 0) {
      const payment = { ...payer, name: String(values.customerName ?? "").trim(), day, revenue: amount };
      contacts.push(payment);
      enrollmentByPayment.set(payment, row.id);
      if (orderKey) byOrder.set(orderKey, payment);
    }
  }
  return contacts.map(contact => ({ contact, enrollmentId: enrollmentByPayment.get(contact) }));
}

export function addPaidApplicantContacts({ phones, emails }: PaidApplicantContacts, snapshot: RosterSnapshot) {
  function addContact(phone: unknown, email: unknown) {
    const keys = contactKeys(phone, email);
    for (const number of keys.phones) phones.add(number);
    for (const address of keys.emails) emails.add(address);
  }
  const { orders, enrollments } = activePaymentRecords(snapshot);
  for (const order of orders) addContact(order.phone, order.email);
  for (const row of enrollments) {
    const values = row.normalized_values;
    addContact(row.normalized_phone || values.phone, values.email);
    if (values.hasDifferentStudent === true) addContact(values.studentPhone, null);
  }
}

export function isUnpaidApplicant(row: Applicant, { phones, emails }: PaidApplicantContacts) {
  return !phones.has(applicantPhoneKey(row.phone)) && !emails.has(applicantEmailKey(row.email));
}

export function unpaidApplicants(rows: Applicant[], snapshot: RosterSnapshot, query: string) {
  const contacts: PaidApplicantContacts = { phones: new Set(), emails: new Set() };
  addPaidApplicantContacts(contacts, snapshot);
  return filterApplicants(rows, query).filter(row => isUnpaidApplicant(row, contacts));
}
