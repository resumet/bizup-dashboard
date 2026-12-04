import { toKoreaDate } from "@/lib/course-operations/schedule";
import { formatPhoneSalesPhone, safePhoneSalesFilenamePart, type PhoneSalesContact } from "@/lib/phone-sales/jobs";
import type { Applicant } from "./model";

export type RequiredPhoneSalesContact = Pick<PhoneSalesContact, "name" | "phone">;

export function freeStudentsPhoneSalesFilename(instructor: string | null, webinarAt: string | null) {
  const name = safePhoneSalesFilenamePart(instructor ?? "");
  const date = toKoreaDate(webinarAt ?? "") || "날짜미정";
  return `${name}-${date}-무료수강생명단.csv`;
}

export function normalizeKoreanMobilePhone(value: unknown) {
  const digits = String(value ?? "").replace(/\D/gu, "");
  return /^01\d\d{8}$/u.test(digits) ? digits : "";
}

export function freeStudentsPhoneSalesContacts(rows: Applicant[], required: RequiredPhoneSalesContact[] = []): PhoneSalesContact[] {
  const contacts = new Map<string, PhoneSalesContact>();
  function add(name: string, value: unknown) {
    const phone = normalizeKoreanMobilePhone(value);
    if (!phone || contacts.has(phone)) return;
    contacts.set(phone, {
      name: name.trim(),
      phone,
      email: "",
      sourceFiles: [],
    });
  }
  for (const row of required) add(row.name, row.phone);
  for (const row of rows) add(String(row.username ?? ""), row.phone);
  return Array.from(contacts.values()).sort((left, right) => left.name.localeCompare(right.name, "ko-KR"));
}

export function freeStudentsPhoneSalesCsv(rows: Applicant[], required: RequiredPhoneSalesContact[] = []) {
  const contacts = freeStudentsPhoneSalesContacts(rows, required);
  const csvCell = (value: string) => `"${(/^[=+@-]/u.test(value) ? "'" : "") + value.replaceAll('"', '""')}"`;
  const csv = `\uFEFF${[["이름", "전화번호"], ...contacts.map((contact) => [contact.name, formatPhoneSalesPhone(contact.phone)])]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n")}`;
  return { contacts, csv };
}
