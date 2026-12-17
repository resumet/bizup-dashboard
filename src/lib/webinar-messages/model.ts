import { canMapVariableToRecipientName } from "@/lib/messages/automation-config";
import { renderMessagePreview } from "@/lib/messages/preview";

export const sessions = { webinar: "무료웨비나", encore1: "앵콜 1차", encore2: "앵콜 2차" } as const;
export type Session = keyof typeof sessions;
export type Channel = "talk" | "text";
export const channels = { talk: "알림톡", text: "문자" };
const moments = {
  six: ["6시간 전", -360], morning: ["당일 오전 10시", "morning"], hour: ["1시간 전", -60],
  ten: ["10분 전", -10], start: ["시작 직후", 0], half: ["30분 후", 30],
  later: ["1시간 후", 60], last: ["2시간 30분 후", 150], end: ["종료 직후", "end"],
} as const;
type Moment = keyof typeof moments;
const agenda: Record<Session, Moment[]> = {
  webinar: ["six","hour","ten","start","half","later","last","end"],
  encore1: ["morning","hour","ten","start","half","later","end"],
  encore2: ["hour","ten","start","half","end"],
};
export const slots = (Object.keys(sessions) as Session[]).flatMap(session => agenda[session].map(moment => ({
  id: session + "." + moment, session, moment, label: moments[moment][0],
})));
export function plannerSelection(query: { slot?: string | string[]; channel?: string | string[]; warmup?: string | string[] }) {
  const slot = slots.find(item => item.id === query.slot);
  const warmupDay = typeof query.warmup === "string" && /^[0-5]$/u.test(query.warmup) ? Number(query.warmup) : null;
  const channel: Channel = slot && query.channel === "talk" ? "talk" : "text";
  return { slotId: slot?.id ?? slots[0].id, channel, warmupDay };
}

export type Schedule = { starts_at: string | null; live_link: string; revision: number };
export type TextDraft = { body: string; revision: number };
export type Template = { id: string; name: string; code: string; type: string; keys: string[]; body: string };
export type Draft = { template_id: string; variables: Record<string,string>; revision: number };
export type Dispatch = { webinar_slot: string; webinar_channel: Channel; status: string; requested_count: number; success_count: number; failed_count: number; created_at: string };
export const dispatchLabel = (status: string) => ({
  processing: "발송 중", completed: "발송 완료", partial_failed: "일부 실패", failed: "실패", unconfirmed: "접수 확인 필요",
} as Record<string,string>)[status] ?? "결과 확인 중";
export function localInput(iso: string | null) {
  return iso ? new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0,16) : "";
}
export function plannedTime(moment: Moment, schedule: Schedule) {
  const offset = moments[moment][1];
  if (offset === "end") return null;
  if (!schedule.starts_at) return null;
  if (offset === "morning") return localInput(schedule.starts_at).slice(0,10) + "T10:00:00+09:00";
  return new Date(Date.parse(schedule.starts_at) + offset * 60000).toISOString();
}
export function suggestedTalkCode(session: Session, moment: Moment) {
    if (moment === "ten" && session !== "webinar") return session === "encore1" ? "10minutes_before_1st_encore" : "10minutes_before_2nd_encore";
    if (moment === "start") return "inform_live_start";
    if (["six","hour","ten","morning"].includes(moment)) return "remind_2";
    if (moment !== "end") return "dedicated_entry_link_guide_2";
  return "";
}
export type CourseInfo = { id: string; name: string; instructor_name: string; freeChatLink?: string };
export const isQuantityVariable = (key: string) => /^(?:시청자\s*수|인원\s*수|신청자\s*수|금액)$/u.test(key);
export function messageValues(template: Template, course: CourseInfo, session: Session, schedule: Schedule, overrides: Record<string,string>) {
  const time = localInput(schedule.starts_at).replace("T"," ");
  const link = template.code === "remind_2" ? course.freeChatLink ?? "" : schedule.live_link;
  const defaults: Record<string,string> = { 강좌명: course.name, 강의명: course.name, 강사명: course.instructor_name,
    강의시간: time, 시간: time, 일시: time, 링크: link, 링크명: link,
    입장링크: link, 세션명: sessions[session], 차수: sessions[session] };
  const names = template.keys.filter(canMapVariableToRecipientName);
  const variables = Object.fromEntries(template.keys.filter(k => !names.includes(k)).map(k => {
    const value = (overrides[k] ?? defaults[k] ?? "").trim();
    return [k, isQuantityVariable(k) && /^\d+$/u.test(value) ? value.replace(/\B(?=(\d{3})+(?!\d))/gu,",") : value];
  }));
  return { names, variables };
}
export function previewMessage(template: Template, variables: Record<string,string>, names: string[], sample: string) {
  const values = { ...variables, ...Object.fromEntries(names.map(k => [k,sample || "신청자"])) };
  const preview = renderMessagePreview(template.body, values);
  if (template.body.trim() && preview.missingVariables.every(k => template.keys.includes(k))) return preview;
  return { ...preview, content: ["템플릿 본문 전체를 미리볼 수 없어 적용할 변수 값을 표시합니다.",template.name,
    ...template.keys.map(k => k + " · " + (values[k] || "입력 필요"))].join("\n") };
}
