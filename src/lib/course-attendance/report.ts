import { createContactResolver } from "@/lib/course-operations/closing-report-payers";
import { applicantEmailKey, applicantPhoneKey, type coursePayerContacts } from "@/lib/free-students/unpaid";
import { formatApplicantDateTime, type Applicant } from "@/lib/free-students/model";
import { formatPhone } from "@/lib/jobs/filter";
import type { AttendancePerson, AttendanceReport } from "./model";

export type CheckIn = {
  kakao_id: string; name: string; phone: string; email: string; course_name: string; attended_at: string;
};
type Contact = { name: string; phones: string[]; emails: string[] };

function contact(name: unknown, phone: unknown, email: unknown): Contact {
  return { name: typeof name === "string" ? name.trim() : "", phones: [applicantPhoneKey(phone)].filter(Boolean),
    emails: [applicantEmailKey(email)].filter(Boolean) };
}

export function buildAttendanceReport(title: string, applicants: Pick<Applicant, "username" | "phone" | "email">[] | null,
  payments: ReturnType<typeof coursePayerContacts>, first: CheckIn[], second: CheckIn[]): AttendanceReport {
  const free = (applicants ?? []).map(row => contact(row.username, row.phone, row.email));
  const paid = payments.filter(p => p.revenue > 0);
  const accounts = new Map<string, Contact>();
  for (const entry of [...first, ...second]) {
    const profile = contact(entry.name, entry.phone, entry.email);
    const prior = accounts.get(entry.kakao_id);
    if (prior) {
      prior.phones.push(...profile.phones);
      prior.emails.push(...profile.emails);
    } else accounts.set(entry.kakao_id, profile);
  }
  // A verified Kakao account links both visits even if its phone number changed.
  const resolve = createContactResolver([...accounts.values(), ...free, ...paid]);
  const people = new Map<string, AttendancePerson>();
  let excluded = 0;
  function person(profile: Contact) {
    const key = resolve(profile.phones[0], profile.emails[0]);
    if (!key) { excluded++; return null; }
    const row = people.get(key) ?? { name: "", phone: "", email: "", course: title, applied: false, paid: false, first: "", second: "" };
    row.name ||= profile.name;
    row.phone ||= formatPhone(profile.phones[0] ?? "");
    row.email ||= profile.emails[0] ?? "";
    people.set(key, row);
    return row;
  }
  for (const profile of accounts.values()) person(profile);
  for (const profile of free) {
    const row = person(profile);
    if (row) row.applied = true;
  }
  for (const profile of paid) {
    const row = person(profile);
    if (row) row.paid = true;
  }
  function mark(entries: CheckIn[], field: "first" | "second") {
    return entries.map(entry => {
      const profile = accounts.get(entry.kakao_id)!;
      const row = people.get(resolve(profile.phones[0], profile.emails[0])!)!;
      const time = formatApplicantDateTime(entry.attended_at);
      if (!row[field] || time < row[field]) row[field] = time;
      return { entry, row, time };
    });
  }
  const one = mark(first, "first");
  const two = mark(second, "second");
  function original(entries: typeof one, field: "first" | "second") {
    return entries.map(({ entry, row, time }) => ({ ...row, name: entry.name, phone: formatPhone(entry.phone),
      email: entry.email, course: entry.course_name, [field]: time }));
  }
  return { people: [...people.values()], first: original(one, "first"), second: original(two, "second"),
    hasRoster: applicants !== null, excluded };
}
