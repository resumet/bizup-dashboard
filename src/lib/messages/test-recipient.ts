import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";

export const DEFAULT_ROSTER_TEST_RECIPIENT = { name: "권정인", phone: "010-2378-7490" };

export function parseRosterTestRecipient(value: unknown) {
  const input = value && typeof value === "object" ? value : {};
  const name = "name" in input && typeof input.name === "string" ? input.name.trim() : "";
  const phone = "phone" in input && typeof input.phone === "string" ? normalizeOrderStudentPhone(input.phone) : "";
  if (!name || name.length > 100) return { error: "테스트 수신자 이름을 1~100자로 입력해 주세요." } as const;
  if (!phone) return { error: "테스트 수신자의 전화번호를 010-0000-0000 형식으로 입력해 주세요." } as const;
  return { name, phone } as const;
}
