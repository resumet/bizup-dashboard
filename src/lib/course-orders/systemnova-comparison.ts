import { normalizePhoneForStorage } from "@/lib/import/roster";
import { rosterRecipient } from "@/lib/jobs/linked-student";
import { isPartialRefundRosterRow } from "@/lib/jobs/partial-refund";
import { refundDate } from "@/lib/jobs/refund";
import type { RosterRow } from "@/lib/jobs/types";

type Contact = { name: string; phone: string; email: string };
export type ComparisonStudent = Contact & { source: "결제자" | "수신 수강생" | "시스템노바"; isEmployee?: boolean };
export type SystemNovaComparison = {
  dashboardCount: number;
  systemNovaCount: number;
  matchedCount: number;
  dashboardOnly: ComparisonStudent[];
  systemNovaOnly: ComparisonStudent[];
};

export function dashboardComparisonStudents(rows: RosterRow[]) {
  const people: ComparisonStudent[] = [];
  for (const row of rows) {
    if (refundDate(row.values) && !isPartialRefundRosterRow(row)) continue;
    people.push({
      name: row.values.customerName || "", phone: row.normalizedPhone || row.values.phone || "",
      email: row.values.email || "", source: "결제자",
    });
    if (row.values.hasDifferentStudent) {
      const recipient = rosterRecipient(row);
      if (recipient.name || recipient.phone) people.push({ ...recipient, email: "", source: "수신 수강생" });
    }
  }
  return people;
}

type Identity = { student: ComparisonStudent; phone: string; email: string; name: string };
function identify(student: ComparisonStudent): Identity {
  const rawPhone = student.phone.normalize("NFKC").trim();
  const digits = /^[+\d()\s.-]+$/u.test(rawPhone) ? normalizePhoneForStorage(rawPhone) ?? "" : "";
  const email = student.email.normalize("NFKC").trim().toLowerCase();
  const name = student.name.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
  return {
    student, phone: /^0\d{8,10}$/u.test(digits) ? digits : "",
    email: /^[^@\s*]+@[^@\s*]+\.[^@\s*]+$/u.test(email) ? email : "",
    name: name && !/[*•●]/u.test(name) && !/^[-—]+$/u.test(name) ? name : "",
  };
}

function groupBy(people: Identity[], keyOf: (person: Identity) => string) {
  const groups = new Map<string, Identity[]>();
  for (const person of people) {
    const key = keyOf(person);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(person);
    else groups.set(key, [person]);
  }
  return groups;
}

// Multiple saved payments can represent a single learner. Keep family members sharing a contact separate.
function uniquePeople(students: ComparisonStudent[]) {
  const people = students.map(identify);
  const kept = new Set(people);
  for (const field of ["phone", "email"] as const) {
    const groups = groupBy([...kept], p => p[field] && JSON.stringify([p.name, p[field]]));
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      if (field === "email" && new Set(group.map(p => p.phone).filter(Boolean)).size > 1) continue;
      const person = group.find(p => p.student.source === "결제자") ?? group[0];
      for (const duplicate of group) {
        if (person === duplicate) continue;
        if (!person.email && duplicate.email) {
          person.email = duplicate.email;
          person.student = { ...person.student, email: duplicate.student.email };
        }
        if (!person.phone && duplicate.phone) {
          person.phone = duplicate.phone;
          person.student = { ...person.student, phone: duplicate.student.phone };
        }
        kept.delete(duplicate);
      }
    }
  }
  return [...kept];
}

export function compareSystemNovaStudents(dashboard: ComparisonStudent[], systemNova: Contact[]): SystemNovaComparison {
  const left = uniquePeople(dashboard);
  const right = uniquePeople(systemNova.map(person => ({ ...person, source: "시스템노바" })));
  const leftOnly = new Set(left), rightOnly = new Set(right);
  const compatiblePhones = (a: Identity, b: Identity) => !a.phone || !b.phone || a.phone === b.phone;
  function match(key: (p: Identity) => string, compatible: (a: Identity, b: Identity) => boolean = () => true) {
    const otherGroups = groupBy(right, key);
    for (const [identity, group] of groupBy(left, key)) {
      const other = otherGroups.get(identity);
      if (group.length !== 1 || other?.length !== 1) continue;
      const a = group[0], b = other[0];
      if (leftOnly.has(a) && rightOnly.has(b) && compatible(a, b)) {
        leftOnly.delete(a);
        rightOnly.delete(b);
      }
    }
  }
  match(p => p.phone && p.name && JSON.stringify([p.phone, p.name]));
  match(p => p.phone);
  match(p => p.email && p.name && JSON.stringify([p.email, p.name]), compatiblePhones);
  match(p => p.email, compatiblePhones);
  // A name can fill gaps, but never override conflicting contact details or disambiguate homonyms.
  match(p => p.name, (a, b) => compatiblePhones(a, b) && (!a.email || !b.email || a.email === b.email));
  return {
    dashboardCount: left.length, systemNovaCount: right.length, matchedCount: left.length - leftOnly.size,
    dashboardOnly: [...leftOnly].map(p => p.student), systemNovaOnly: [...rightOnly].map(p => p.student),
  };
}

export function markSystemNovaEmployees(result: SystemNovaComparison, employeeIndices: ReadonlySet<number>): SystemNovaComparison {
  return {
    ...result,
    systemNovaOnly: result.systemNovaOnly.map((student, index) =>
      employeeIndices.has(index) ? { ...student, isEmployee: true } : student),
  };
}
