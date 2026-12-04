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
export type PhraseField = keyof typeof phraseFields;
export type PhraseBinding = { field: PhraseField } | { manual: string };
const tokenPattern = /#\{([^{}\r\n]*)\}/gu;

export function variableError(body: string) {
  if (body.replace(tokenPattern, "").includes("#{")) return "변수의 중괄호를 확인해 주세요.";
  for (const [, name] of body.matchAll(tokenPattern)) {
    if (!name.trim() || name !== name.trim()) return "변수 이름을 공백 없이 시작하고 끝내 주세요.";
  }
  return "";
}

export function generateCoursePhrase(body: string, course?: PhraseCourse, bindings: ReadonlyMap<string, PhraseBinding> = new Map()) {
  const variables = new Map<string, { field: PhraseField | ""; value: string }>();
  const text = body.replace(tokenPattern, (token, name: string) => {
    let row = variables.get(name);
    if (!row) {
      const binding = bindings.get(name);
      const field = binding ? ("field" in binding ? binding.field : "") : (Object.hasOwn(phraseFields, name) ? name as PhraseField : "");
      let value = binding && "manual" in binding ? binding.manual : "";
      if (field && course) {
        value = course[phraseFields[field]]?.trim() ?? "";
        if (value && (field === "웨비나날짜" || field === "개강일")) {
          const date = formatWebinarDate(value);
          value = date === "—" ? "" : date;
        }
      }
      row = { field, value };
      variables.set(name, row);
    }
    return row.value.trim() ? row.value : token;
  });
  const rows = Array.from(variables, ([name, row]) => ({ name, ...row }));
  return { text, rows, complete: rows.every(row => !!row.value.trim()) };
}
