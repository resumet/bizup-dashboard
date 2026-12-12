import { validateCourseDocumentImageFile } from "@/lib/course-documents/image-file";
import { toKoreaDate, toKoreaTime } from "@/lib/course-operations/schedule";

export const warmupDays = [5, 4, 3, 2, 1, 0] as const;
export const warmupImageLimit = 4 * 1024 * 1024;
export const imageSlots = [
  { number: 1, field: "image", action: "imageAction", column: "image_webp", flag: "has_image" },
  { number: 2, field: "image2", action: "imageAction2", column: "image_webp_2", flag: "has_image_2" },
  { number: 3, field: "image3", action: "imageAction3", column: "image_webp_3", flag: "has_image_3" },
] as const;
export const warmupFields = "days_before,body,has_image,has_image_2,has_image_3,revision";
export type Warmup = { days_before: number; body: string; revision: number } & Record<(typeof imageSlots)[number]["flag"], boolean>;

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

export function defaultWarmupBody(startsAt: string | null, day: number) {
  const marker = day ? `D-${day}` : "D-Day";
  const date = toKoreaDate(startsAt ?? "");
  let schedule = "[웨비나 날짜와 시간]";
  let shortSchedule = schedule;
  let reminder = "라이브 시간은";
  if (date) {
    const localDay = new Date(date + "T00:00:00Z");
    const weekday = localDay.getUTCDay();
    const weekdayName = "일월화수목금토"[weekday];
    const [hour, minute] = toKoreaTime(startsAt!).split(":").map(Number);
    const period = hour < 12 ? "오전" : hour >= 18 ? "저녁" : "오후";
    const hour12 = hour % 12 || 12;
    const calendar = `${localDay.getUTCMonth() + 1}월 ${localDay.getUTCDate()}일(${weekdayName})`;
    schedule = `${calendar} ${period} ${hour12}시${minute ? ` ${minute}분` : ""}`;
    shortSchedule = `${calendar} ${period} ${hour12}:${String(minute).padStart(2, "0")}`;
    const week = day > (weekday + 6) % 7 ? "다음 주" : "이번 주";
    const when = day === 0 ? "오늘" : day === 1 ? "내일" : `${week} ${weekdayName}요일`;
    reminder = `${when} ${period}${period === "오후" ? "는" : "은"}`;
  }
  return `[${marker}]숏폼 대행 3개월 만에 월 5,000 찍은 방법, 전부 공개

편집 잘하는 사람은 정말 많아요.
그런데 왜 다들 일감이 끊길까요?

광고주가 "먼저" 찾아오는 구조가 없어서예요.

저는 문의가 들어오면
카톡이 알아서 나가고,
실시간 결제까지 이어지는 구조로 일하고 있어요.
그래서 재계약률 100%가 나왔습니다.

이 구조, ${schedule} 라이브에서
처음부터 끝까지 보여드릴게요.

✅ 광고주 문의가 매일 쌓이는 비밀 세팅
✅ 카톡이 알아서 나가는 자동화
✅ 실시간 결제까지 이어지는 구조
✅ 편집 몰라도 돈 받는 자리 고르는 법

${shortSchedule}

${marker}, ${reminder} 꼭 비워두세요`;
}
