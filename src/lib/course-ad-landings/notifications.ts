import "server-only";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { sendShoongCustomMessage } from "@/lib/shoong/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { freeChatUrl } from "./model";

type Channel = "alimtalk" | "lms";
type Applicant = { applicant_name: string; phone: string };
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

export async function sendCompletion(channel: Channel, person: Applicant, info: ReturnType<typeof messageInfo>, template = templates[channel]) {
  const phone = normalizeOrderStudentPhone(person.phone);
  if (!phone) return "failed";
  const talk = channel === "alimtalk";
  const variables = completionVariables(channel, person.applicant_name, info);
  const response = await sendShoongCustomMessage(phone, template,
    talk ? "at" : "lms", variables, { retry: false });
  return response.ok ? "accepted" : response.unknown ? "unknown" : "failed";
}

export async function notifyDomesticApplicant(courseId: string, person: Applicant & { kakao_id: string }) {
  const admin = createAdminClient();
  const { data, error } = await admin.from("course_ad_landings")
    .select("notify_alimtalk,notify_lms,free_chat_code,courses!inner(name,free_webinar_at,free_kakao_room_1_short_link)")
    .eq("course_id", courseId).eq("variant", "domestic").single();
  if (error) throw new Error("신청 완료 발송 설정 조회 실패");
  const course = Array.isArray(data.courses) ? data.courses[0] : data.courses;
  await Promise.all((["alimtalk", "lms"] as const).map(async channel => {
    if (!data[`notify_${channel}`]) return;
    let status = "failed";
    try {
      status = await sendCompletion(channel, person, messageInfo(course, data.free_chat_code));
    } catch { /* Configuration errors are recorded on the application. */ }
    const saved = await admin.from("course_ad_applications").update({ [channel + "_status"]: status })
      .eq("course_id", courseId).eq("kakao_id", person.kakao_id).eq("variant", "domestic");
    if (saved.error || status !== "accepted") console.error("국내매체 신청 안내 처리 확인 필요", courseId, channel, status, saved.error?.code);
  }));
}
