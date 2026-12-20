import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { applicantEmailKey, applicantPhoneKey, coursePaymentRecords } from "@/lib/free-students/unpaid";
import { rosterRecipient } from "@/lib/jobs/linked-student";
import { isPartialRefundRosterRow } from "@/lib/jobs/partial-refund";
import { refundDate } from "@/lib/jobs/refund";
import type { RosterRow } from "@/lib/jobs/types";
import { createContactResolver } from "./closing-report-payers";

export type StudentHistory = {
  rowId: number;
  name: string;
  phone: string;
  email: string;
  applied: string[];
  enrolled: string[];
  paid: { courseId: string; amount: number }[];
  amount: number;
};

type Contact = { name: string; phones: string[]; emails: string[] };
type Entry = Contact & { courseId: string; fallback: string; cents: number | null };

// Reduce snapshots immediately. No original order payloads, notes or free rosters go to the browser.
export function courseStudentEntries(courseId: string, snapshot: RosterSnapshot): Entry[] {
  const entries: Entry[] = [];
  const regular = new Set<string>();
  for (const row of snapshot.enrollments) {
    const values = row.normalized_values as RosterRow["values"];
    if (refundDate(values) && !isPartialRefundRosterRow({ values })) continue;
    const recipient = rosterRecipient({ normalizedPhone: row.normalized_phone || values.phone, values });
    const phone = applicantPhoneKey(recipient.phone);
    const email = values.hasDifferentStudent ? "" : applicantEmailKey(values.email);
    if (!values.hasDifferentStudent) regular.add(row.id);
    entries.push({
      courseId, name: String(recipient.name ?? "").trim(), phones: phone ? [phone] : [],
      emails: email ? [email] : [], fallback: row.id, cents: null,
    });
  }
  for (const [index, { contact, enrollmentId }] of coursePaymentRecords(snapshot).entries()) {
    if (!(contact.revenue > 0)) continue;
    entries.push({
      courseId, ...contact, cents: Math.round(contact.revenue * 100),
      fallback: enrollmentId && regular.has(enrollmentId) ? enrollmentId : `payment-${index}`,
    });
  }
  return entries;
}

export function createStudentAnalysis(entries: Entry[]) {
  const resolve = createContactResolver(entries);
  const people = new Map<string, {
    name: string; phone: string; email: string;
    applied: Set<string>; enrolled: Set<string>; payments: Map<string, number>;
  }>();
  for (const entry of entries) {
    const key = resolve(entry.phones[0], entry.emails[0]) ?? `unmatched:${entry.courseId}:${entry.fallback}`;
    const person = people.get(key) ?? {
      name: "", phone: "", email: "", applied: new Set<string>(), enrolled: new Set<string>(), payments: new Map<string, number>(),
    };
    person.name ||= entry.name;
    person.phone ||= entry.phones[0] ?? "";
    person.email ||= entry.emails[0] ?? "";
    if (entry.cents === null) person.enrolled.add(entry.courseId);
    else person.payments.set(entry.courseId, (person.payments.get(entry.courseId) ?? 0) + entry.cents);
    people.set(key, person);
  }

  return {
    addApplications(courseId: string, rows: readonly { phone: unknown; email: unknown }[]) {
      // An address shared by multiple applicants must not transfer a course to the wrong student.
      const owners = new Map<string, string | null>();
      for (const row of rows) {
        const email = applicantEmailKey(row.email);
        const phone = applicantPhoneKey(row.phone);
        if (!email || !phone) continue;
        const owner = resolve(phone, null) ?? phone;
        owners.set(email, !owners.has(email) || owners.get(email) === owner ? owner : null);
      }
      for (const row of rows) {
        const email = applicantEmailKey(row.email);
        const key = resolve(row.phone, owners.get(email) === null ? null : email);
        if (key) people.get(key)?.applied.add(courseId);
      }
    },
    // Inputs arrive in the dashboard's nearest-webinar order, including historical courses.
    rows(): StudentHistory[] {
      return Array.from(people.values(), ({ name, phone, email, applied, enrolled, payments }, rowId) => ({
        rowId, name, phone, email, applied: [...applied], enrolled: [...enrolled],
        paid: Array.from(payments, ([courseId, cents]) => ({ courseId, amount: cents / 100 })),
        amount: [...payments.values()].reduce((sum, cents) => sum + cents, 0) / 100,
      })).sort((a, b) => b.paid.length - a.paid.length || b.amount - a.amount || a.name.localeCompare(b.name, "ko"));
    },
  };
}
