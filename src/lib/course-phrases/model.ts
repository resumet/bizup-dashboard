import { formatWebinarDate } from "@/lib/course-operations/webinar-proximity";

export const phraseFields = {
  강사명: "instructor_name",
  강의명: "name",
  설문폼주소: "pre_question_form_link",
  웨비나날짜: "free_webinar_at",
  개강일: "starts_at",
  무료단톡방주소: "free_kakao_room_1_link",
  랜딩페이지주소: "landing_page_link",
  결제페이지주소: "basic_payment_page_link",
  유튜브라이브주소: "course_viewing_link",
} as const;

export type PhraseCourse = { id: string; cohort: string | null } & Record<typeof phraseFields[keyof typeof phraseFields], string | null>;
export type PhraseTemplate = { id: string; title: string; body: string; revision: number };
const tokenPattern = /#\{([^{}\r\n]*)\}/gu;

export function variableError(body: string) {
  if (body.replace(tokenPattern, "").includes("#{")) return "변수의 중괄호를 확인해 주세요.";
  for (const [, name] of body.matchAll(tokenPattern)) {
    if (!Object.hasOwn(phraseFields, name)) return `등록되지 않은 변수입니다. #{${name}}`;
  }
  return "";
}

export function generateCoursePhrase(body: string, course: PhraseCourse) {
  const invalid = variableError(body);
  if (invalid) return { text: "", error: invalid };
  const missing = new Set<string>();
  const text = body.replace(tokenPattern, (_, name: keyof typeof phraseFields) => {
    const field = phraseFields[name];
    const value = course[field]?.trim() ?? "";
    if (value && (field === "free_webinar_at" || field === "starts_at")) {
      const date = formatWebinarDate(value);
      if (date !== "—") return date;
    } else if (value) return value;
    missing.add(name);
    return "";
  });
  return missing.size ? { text: "", error: `강의 상세에서 다음 항목을 입력해 주세요. ${[...missing].join(", ")}` } : { text, error: "" };
}
