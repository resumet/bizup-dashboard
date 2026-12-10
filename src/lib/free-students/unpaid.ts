import { isPaymentBeforeWebinar } from "@/lib/course-orders/eligibility";
import { hasActualPayment } from "@/lib/course-orders/filter";
import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { normalizePhoneForStorage } from "@/lib/import/roster";
import { refundDate } from "@/lib/jobs/refund";
import { filterApplicants, type Applicant } from "./model";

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

export function coursePayerContacts(snapshot: RosterSnapshot) {
  const { orders, enrollments } = activePaymentRecords(snapshot);
  const byOrder = new Map(orders.map(order => [order.record_key, contactKeys(order.phone, order.email)]));
  const contacts = [...byOrder.values()];
  for (const row of enrollments) {
    if (row.is_extra_participant) continue;
    const values = row.normalized_values;
    const linked = typeof values.orderRecordKey === "string" ? byOrder.get(values.orderRecordKey) : undefined;
    const payer = contactKeys(row.normalized_phone || values.phone, values.email);
    if (linked) {
      for (const number of payer.phones) if (!linked.phones.includes(number)) linked.phones.push(number);
      for (const address of payer.emails) if (!linked.emails.includes(address)) linked.emails.push(address);
    } else {
      // The roster's paymentAmount is the remaining revenue after a partial refund.
      const amount = Number(String(values.paymentAmount ?? "").replace(/,/gu, ""));
      if (Number.isFinite(amount) && amount > 0) contacts.push(payer);
    }
  }
  return contacts;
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
