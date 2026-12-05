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

function emailKey(value: unknown) {
  const email = String(value ?? "").trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email) ? email : "";
}

export type PaidApplicantContacts = { phones: Set<string>; emails: Set<string> };

export function addPaidApplicantContacts({ phones, emails }: PaidApplicantContacts, snapshot: RosterSnapshot) {
  function addContact(phone: unknown, email: unknown) {
    for (const number of String(phone ?? "").split(" / ").map(applicantPhoneKey)) if (number) phones.add(number);
    for (const address of String(email ?? "").split(" / ").map(emailKey)) if (address) emails.add(address);
  }

  const inactiveKeys = new Set(snapshot.supersededOrderKeys);
  const activeEnrollments = snapshot.enrollments.filter(row => {
    const values = row.normalized_values;
    if (!refundDate(values) || values.partialRefunded === true || values.refundSource === "partial_refund") return true;
    if (typeof values.orderRecordKey === "string") inactiveKeys.add(values.orderRecordKey);
    return false;
  });
  for (const order of snapshot.orders) {
    if (inactiveKeys.has(order.record_key)) continue;
    // A pending refund does not revoke an existing paid enrollment.
    if (/환불(?:대기|요청|신청|취소)/u.test(order.status.normalize("NFKC").replace(/\s/gu, ""))) continue;
    if (isPaymentBeforeWebinar(order.payment_date, snapshot.webinarDate) || !hasActualPayment({
      status: order.status, paymentAmount: order.payment_amount, refundAmount: order.refund_amount, currentAmount: order.current_amount,
    })) {
      inactiveKeys.add(order.record_key);
      continue;
    }
    addContact(order.phone, order.email);
  }
  for (const row of activeEnrollments) {
    const values = row.normalized_values;
    if (typeof values.orderRecordKey === "string" && inactiveKeys.has(values.orderRecordKey)) continue;
    addContact(row.normalized_phone || values.phone, values.email);
    if (values.hasDifferentStudent === true) addContact(values.studentPhone, null);
  }
}

export function isUnpaidApplicant(row: Applicant, { phones, emails }: PaidApplicantContacts) {
  return !phones.has(applicantPhoneKey(row.phone)) && !emails.has(emailKey(row.email));
}

export function unpaidApplicants(rows: Applicant[], snapshot: RosterSnapshot, query: string) {
  const contacts: PaidApplicantContacts = { phones: new Set(), emails: new Set() };
  addPaidApplicantContacts(contacts, snapshot);
  return filterApplicants(rows, query).filter(row => isUnpaidApplicant(row, contacts));
}
