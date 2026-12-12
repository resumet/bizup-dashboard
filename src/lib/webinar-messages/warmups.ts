import { validateCourseDocumentImageFile } from "@/lib/course-documents/image-file";
import { toKoreaDate } from "@/lib/course-operations/schedule";

export const warmupDays = [5, 4, 3, 2, 1, 0] as const;
export const warmupImageLimit = 4 * 1024 * 1024;
export type Warmup = { days_before: number; body: string; has_image: boolean; revision: number };

export function warmupLabel(day: number) {
  return day === 0 ? "D-Day" : `D-${day}일`;
}

export function warmupDate(startsAt: string | null, day: number) {
  const date = toKoreaDate(startsAt ?? "");
  if (!date) return "";
  const result = new Date(date + "T00:00:00Z");
  result.setUTCDate(result.getUTCDate() - day);
  return result.toISOString().slice(0, 10);
}

export function validateWarmupImage(file: Pick<File, "type" | "size">) {
  if (!file.size || file.size > warmupImageLimit) throw new Error("4MB 이하의 이미지 파일을 선택해 주세요.");
  validateCourseDocumentImageFile(file);
}
