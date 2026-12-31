import "server-only";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { sendShoongCustomMessage } from "@/lib/shoong/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { completionVariables, messageInfo, templates, MissingChatLink, type Channel } from "./notification-content";
import { previewCompletion } from "./notification-preview";
export { completionVariables, messageInfo, templates };
type Applicant = { applicant_name: string; phone: string };

export async function sendCompletion(channel: Channel, person: Applicant, info: ReturnType<typeof messageInfo>, template = templates[channel]) {
  const phone = normalizeOrderStudentPhone(person.phone);
  if (!phone) return "failed";
  const content = await previewCompletion(channel, info, template);
  if ((content.title + content.body).includes("#{")) throw new Error("지원하지 않는 템플릿 변수가 있습니다.");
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
    let templateError: string | null = null;
    try {
      status = await sendCompletion(channel, person, messageInfo(course, data.free_chat_code));
    } catch (error) {
      if (error instanceof MissingChatLink) templateError = error.message;
    }
    const saved = await admin.from("course_ad_applications").update({ [channel + "_status"]: status, [channel + "_template_error"]: templateError })
      .eq("course_id", courseId).eq("kakao_id", person.kakao_id).eq("variant", "domestic");
    if (saved.error || status !== "accepted") console.error("국내매체 신청 안내 처리 확인 필요", courseId, channel, status, saved.error?.code);
  }));
}
