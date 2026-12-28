import { normalizePhoneForStorage } from "@/lib/import/roster";
import { rosterRecipient } from "@/lib/jobs/linked-student";
import { isPartialRefundRosterRow } from "@/lib/jobs/partial-refund";
import { refundDate } from "@/lib/jobs/refund";
import type { RosterRow } from "@/lib/jobs/types";
import { isCashPaymentMethod } from "./student-roster";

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

export type EnrollmentCheck = Contact & {
  cash: boolean;
  manual: boolean;
  options: string[];
  payers: string[];
  status: "missing" | "review" | "registered";
  reason: string;
  account?: Contact;
};

export type EnrollmentReport = SystemNovaComparison & {
  checks: EnrollmentCheck[];
  novaCourseId: string;
  checkedAt: string;
};

// Check access for the intended learner only. The payer's email must never
// qualify a different learner for a match.
export function checkEnrollments(rows: RosterRow[], nova: Contact[]): EnrollmentCheck[] {
  const accounts = nova.map(person => identify({ ...person, source: "시스템노바" }));
  const byPhone = groupBy(accounts, p => p.phone);
  const byEmail = groupBy(accounts, p => p.email);
  const byName = groupBy(accounts, p => p.name);
  const checks = new Map<string, EnrollmentCheck>();
  const claims = new Map<Identity, EnrollmentCheck[]>();
  for (const row of rows) {
    if (refundDate(row.values) && !isPartialRefundRosterRow(row)) continue;
    const linked = row.values.hasDifferentStudent;
    const {name, phone} = linked ? rosterRecipient(row) : {
      name: row.values.customerName || "", phone: row.normalizedPhone || row.values.phone || "",
    };
    const email = linked ? "" : row.values.email || "";
    const person = identify({name, phone, email, source: linked ? "수신 수강생" : "결제자"});
    const key = person.phone || person.email
      ? JSON.stringify([person.name, person.phone, person.email]) : row.id;
    let check = checks.get(key);
    if (!check) {
      check = {name, phone, email, cash:false, manual:false, options:[], payers:[],
        status:"review", reason:"수강생 연락처 부족"};
      checks.set(key, check);
      const candidates = new Set([...(byPhone.get(person.phone) ?? []), ...(byEmail.get(person.email) ?? [])]);
      const [account] = candidates;
      if (candidates.size > 1) {
        check.reason = "연락처에 연결된 계정이 여러 개입니다.";
      } else if (account) {
        check.account = account.student;
        const differences = (["name","phone","email"] as const)
          .filter(field => person[field] && account[field] && person[field] !== account[field])
          .map(field => ({name:"이름",phone:"전화번호",email:"이메일"})[field]);
        if (differences.length) check.reason = differences.join("·") + " 불일치";
        else {
          check.status = "registered";
          check.reason = person.phone && person.phone === account.phone ? "전화번호 일치" : "이메일 일치";
          const group = claims.get(account) ?? [];
          group.push(check);
          claims.set(account, group);
        }
      } else if (byName.has(person.name)) {
        const names = byName.get(person.name)!;
        check.reason = names.length === 1 ? "이름만 일치" : "동명이인 확인 필요";
        if (names.length === 1) check.account = names[0].student;
      } else if (person.phone || person.email) {
        check.status = "missing";
        check.reason = "일치하는 계정 없음";
        if (linked) {
          const payer = identify({name:row.values.customerName || "", phone:row.normalizedPhone || row.values.phone || "",
            email:row.values.email || "", source:"결제자"});
          if (byPhone.has(payer.phone) || byEmail.has(payer.email)) check.reason = "결제자 연락처만 등록됨";
        }
      }
    }
    check.cash ||= isCashPaymentMethod(row.values.paymentMethod);
    check.manual ||= row.isManuallyAdded;
    const option = row.values.optionName?.trim();
    if (option && !check.options.includes(option)) check.options.push(option);
    const payer = row.values.customerName?.trim();
    if (linked && payer && !check.payers.includes(payer)) check.payers.push(payer);
  }
  for (const group of claims.values()) {
    if (group.length < 2) continue;
    for (const check of group) {
      check.status = "review";
      check.reason = "여러 수강생이 한 계정과 일치";
    }
  }
  const priority = {missing:0, review:1, registered:2};
  return [...checks.values()].sort((a,b) => priority[a.status]-priority[b.status] ||
    Number(b.cash)-Number(a.cash) || Number(b.manual)-Number(a.manual));
}
