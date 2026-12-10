import { maskOrderStudentName, maskOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { applicantValue, type Applicant } from "./model";

export const isFieldMcnApplicant = (row: Applicant) => String(row.inflowPath ?? "").trim() === "현장속으로_자체MCN";

function maskPhone(value: string) {
  const raw = value.normalize("NFKC").trim();
  if (/^[\d\s()+.-]+$/u.test(raw)) {
    const domestic = raw.replace(/\D/gu, "").replace(/^(?:0082|82)0?/u, "0");
    const parts = /^(02|0\d{2})\d{4}(\d{4})$/u.exec(domestic);
    if (parts) return `${parts[1]}-****-${parts[2]}`;
  }
  return maskOrderStudentPhone(raw);
}

function maskEmail(value: string) {
  const email = value.trim();
  if (!email) return "—";
  const parts = /^([^@\s]+)(@[^@\s]+)$/u.exec(email);
  if (!parts) return "****";
  const local = Array.from(parts[1]);
  return local.slice(0, -4).join("") + "*".repeat(Math.min(4, local.length)) + parts[2];
}

function membership(value: Applicant["isNewUser"]) {
  const flag = String(value ?? "").trim().toLowerCase();
  if (["true", "1", "y", "yes", "예", "신규", "신규회원"].includes(flag)) return "신규회원";
  if (["false", "0", "n", "no", "아니오", "아니요", "기존", "기존회원"].includes(flag)) return "기존회원";
  return "미확인";
}

export function fieldMcnRows(applicants: Applicant[], masked: boolean) {
  return applicants.filter(isFieldMcnApplicant).map(row => ({
    name: masked ? maskOrderStudentName(String(row.username ?? "")) : applicantValue("username", row.username),
    phone: masked ? maskPhone(String(row.phone ?? "")) : applicantValue("phone", row.phone),
    email: masked ? maskEmail(String(row.email ?? "")) : applicantValue("email", row.email),
    appliedAt: applicantValue("appliedAt", row.appliedAt),
    channel: String(row.mediaChannel ?? "").trim(),
    membership: membership(row.isNewUser),
  }));
}

export type FieldMcnRow = ReturnType<typeof fieldMcnRows>[number];
