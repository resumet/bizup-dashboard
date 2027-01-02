import { z } from "zod";
import { applicantTimestamp } from "@/lib/free-students/model";

export const variables = [
  "name",
  "course_name",
  "instructor_name",
  "webinar_date",
  "webinar_time",
  "group_chat_link",
  "application_link",
  "unsubscribe_link",
] as const;
export const stages = [
  "welcome",
  "welcome_nurture",
  "15",
  "7",
  "5",
  "3",
  "1",
  "0",
  "0-pm",
] as const;
export const labels = [
  "신청 완료 안내",
  "강사 소개 및 첫인사",
  "무료특강 시작 안내",
  "실습 및 참여 유도",
  "실제 사례",
  "무료특강 핵심 내용 안내",
  "참석 준비 및 일정 안내",
  "당일 오전 안내",
  "당일 저녁 안내",
];
export const defaultWelcomeDelay = 10;
export const maxWelcomeDelay = 1440;
export function onApplication(step: string) {
  return step === "welcome" || step === "welcome_nurture";
}
export function dayTime(step: string) {
  return step === "0" ? "10:00" : step === "0-pm" ? "19:00" : null;
}
export function stageName(step: string, days?: number | null) {
  if (step === "welcome") return "즉시";
  if (step === "welcome_nurture") return "웰컴";
  if (step === "0") return "D-Day 오전 10시";
  if (step === "0-pm") return "D-Day 오후 7시";
  return "D-" + (days ?? step);
}
export type Schedule = { step: string; days: number; time: string; delayMinutes?: number };
export function validSchedule({ step, days, time, delayMinutes }: Schedule) {
  if (step === "welcome_nurture")
    return days === 0 && delayMinutes !== undefined && Number.isInteger(delayMinutes)
      && delayMinutes >= 0 && delayMinutes <= maxWelcomeDelay;
  if (delayMinutes !== undefined) return false;
  const at = dayTime(step);
  if (at) return days === 0 && (time === at || time === at + ":00");
  if (step === "welcome") return days === 0;
  return days > 0 && days !== 10 && days !== 12;
}
export const welcome = {
  subject: "{{course_name}} 신청 완료",
  preview: "무료특강 신청이 완료되었습니다.",
  body: "{{name}}님, {{course_name}} 신청이 완료되었습니다.\n{{instructor_name}} 강사 · {{webinar_date}} {{webinar_time}}\n[버튼:무료 단톡방 입장]({{group_chat_link}})\n[신청 정보 확인]({{application_link}})",
};
export const contentSchema = z.object({
  subject: z
    .string()
    .max(200)
    .regex(/^[^\r\n]*$/),
  preview: z.string().max(300),
  body: z.string().max(30000),
});
export type Content = z.infer<typeof contentSchema>;
export function isDefaultReceipt(content: Content) {
  return content.subject === welcome.subject && content.preview === welcome.preview && content.body === welcome.body;
}
// These checks catch obvious mix-ups. An administrator still reviews the wording before activation.
export function receiptIssue(content: Content) {
  const text = [content.subject, content.preview, content.body].join("\n").normalize("NFKC");
  if (/https?:|www\.|!\[|\{\{\s*unsubscribe_link\s*\}\}/i.test(text))
    return "신청 완료 안내에는 단톡방과 신청 정보 링크 변수만 사용할 수 있습니다. 사진과 영상은 웰컴에 넣어 주세요.";
  if (/\(광고\)|강사소개|쿠폰|할인|특가|구매유도|프로모션|지금구매|유료강의신청/.test(text.replace(/\s/g, "")))
    return "신청 완료 안내에는 신청 내역과 참여 방법만 작성하세요. 강사 소개와 홍보 문구는 웰컴에 넣어 주세요.";
  return "";
}
export function approvedReceipt(content: Content & { receiptApproved?: boolean }) {
  return isDefaultReceipt(content) || (content.receiptApproved === true && !receiptIssue(content));
}
export type Course = {
  id: string;
  name: string;
  instructor_name: string | null;
  free_webinar_at: string | null;
  free_kakao_room_1_link?: string | null;
  free_kakao_room_1_short_link?: string | null;
  landing_page_link?: string | null;
};
export type Settings = {
  highlight_color?: string;
  button_color?: string;
  chat: string;
  application: string;
  paused: boolean;
  sync_by?: string | null;
  synced_at?: string | null;
  sync_error?: string | null;
};
export type Person = {
  username?: string;
  email?: string;
  phone?: string;
  appliedAt?: string;
  applicantId?: string;
  customerId?: string;
};
export type Template = {
  id: string;
  content: Content;
  tested: string | null;
  draft_schedule?: Schedule | null;
  updated_at?: string;
};
export const seriesTestAddress = "resumet@gmail.com";
// Both the dashboard and the server query drafts newest first, then by ID.
export function testSeries(templates: Template[]) {
  return stages.flatMap(step => {
    const draft = templates.find(t => t.draft_schedule?.step === step);
    return draft ? [{step, draft, label: stageName(step, draft.draft_schedule?.days)}] : [];
  });
}
export type Campaign = {
  id: string;
  step: string;
  content: Content;
  template_id: string;
  days: number | null;
  at_time: string | null;
  delay_minutes?: number | null;
  due: string | null;
  enabled: boolean;
  activated: string;
};
export type Job = {
  id: string;
  email: string;
  applicant: string;
  campaign_id: string;
  template_id: string;
  content_title: string;
  sent_subject: string | null;
  due: string;
  status: string;
  sent_at: string | null;
  error: string | null;
  ses_id: string | null;
};
export type Reaction = {
  id: string;
  job_id: string;
  occurred_at: string;
  kind: string;
  link: string | null;
};
export const statusNames: Record<string, string> = {
  domain_excluded: "도메인 제외",
  held: "발송 보류",
  excluded: "발송 제외",
  queued: "대기",
  sending: "처리 중",
  accepted: "SES 수락",
  delivered: "전달 성공",
  bounced: "반송",
  complained: "스팸 신고",
  failed: "실패",
  unsubscribed: "수신거부",
  open: "열람 추정",
  click: "클릭",
};
export const normalize = (value?: string | null) =>
  String(value ?? "")
    .trim()
    .toLowerCase();
export const validEmail = (value: string) =>
  /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);
export const kst = (value?: string | null) => {
  const ms = applicantTimestamp(value ?? null);
  return ms === null
    ? ""
    : new Date(ms + 32400000).toISOString().slice(0, 16).replace("T", " ");
};
export function webinarDisplay(value: string | null) {
  const at = kst(value);
  if (!at) return { webinar_date: "", webinar_time: "" };
  const [date, clock] = at.split(" ");
  const weekday = "일월화수목금토"[new Date(date + "T00:00:00Z").getUTCDay()];
  const [hour, minute] = clock.split(":").map(Number);
  const period = hour >= 22 ? "밤" : hour >= 18 ? "저녁" : hour >= 12 ? "오후" : "오전";
  return {
    webinar_date: `${date}(${weekday})`,
    webinar_time: `${period} ${hour % 12 || 12}시${minute ? ` ${minute}분` : ""}`,
  };
}

export function dueAt(webinar: string | null, days: number, time: string) {
  if (!webinar || !kst(webinar)) return "";
  return new Date(
    Date.parse(
      kst(webinar).slice(0, 10) + "T" + time.slice(0, 5) + ":00+09:00",
    ) -
      days * 86400000,
  ).toISOString();
}
export function link(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("링크 주소를 확인하세요.");
  }
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("HTTPS 주소를 사용하세요.");
  return url.href;
}
export function fill(
  content: Content,
  course: Course,
  settings: Settings,
  name: string,
  unsubscribe: string,
) {
  const values = {
    name,
    course_name: course.name,
    instructor_name: course.instructor_name,
    ...webinarDisplay(course.free_webinar_at),
    group_chat_link: settings.chat,
    application_link: settings.application,
    unsubscribe_link: unsubscribe,
  };
  function replace(input: string) {
    if (input.includes("{{webinar_link}}"))
      throw new Error(
        "{{webinar_link}}는 지원하지 않습니다. 단톡방 초대는 {{group_chat_link}}를 사용하세요.",
      );
    const result = input.replace(/\{\{([^{}]+)\}\}/g, (_, key: string) => {
      const value = variables.includes(key as (typeof variables)[number])
        ? values[key as keyof typeof values]?.trim()
        : "";
      if (!value) throw new Error("변수 값을 확인하세요. {{" + key + "}}");
      return key.endsWith("_link") ? link(value) : value;
    });
    if (/\{\{|\}\}/.test(result))
      throw new Error("치환되지 않은 변수가 있습니다.");
    return result;
  }
  const filled = contentSchema.parse({
    subject: replace(content.subject),
    preview: replace(content.preview),
    body: replace(content.body),
  });
  if (!filled.subject.trim() || !filled.body.trim())
    throw new Error("제목과 본문을 입력하세요.");
  return filled;
}
