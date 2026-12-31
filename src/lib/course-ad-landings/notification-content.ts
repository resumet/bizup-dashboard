import { freeChatUrl } from "./model";

export type Channel = "alimtalk" | "lms";
type Course = { name: string; free_webinar_at: string | null; free_kakao_room_1_short_link: string | null };

export function messageInfo(course: Course, code: string) {
  const link = freeChatUrl(course.free_kakao_room_1_short_link);
  if (!link) throw new Error("강의 상세의 ‘무료단톡방-웨비나 유튜브-앵콜 줌 링크’에서 짧은 주소를 등록해 주세요.");
  if (!course.free_webinar_at) throw new Error("무료 웨비나 일시를 등록해 주세요.");
  if (!code.trim()) throw new Error("입장코드를 입력해 주세요. 코드가 없으면 ‘없음’을 입력하세요.");
  const time = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit",
  }).format(new Date(course.free_webinar_at));
  return { 강좌명: course.name, 강의시간: time, 입장코드: code.trim(), 링크명: link };
}

export function completionVariables(channel: Channel, name: string, info: ReturnType<typeof messageInfo>) {
  const talk = channel === "alimtalk";
  const variables = { ...info, 고객명: name };
  if (talk) variables.링크명 = info.링크명.slice("https://".length);
  else {
    for (const key of Object.keys(variables) as (keyof typeof variables)[]) {
      variables[key] = variables[key].replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]/gu, "").trim();
    }
  }
  return variables;
}

export const templates = { alimtalk: "new_free_comp", lms: "lms_biz_comp_info" };

export class MissingChatLink extends Error {
  constructor(channel: Channel, code: string) {
    const where = channel === "alimtalk" ? "알림톡 본문이나 입장 버튼 주소" : "문자 본문";
    super(`[${code}] ${where}에 단톡방 링크 변수 #{링크명}이 없습니다. 변수가 있는 템플릿을 선택해 주세요.`);
  }
}
