import { z } from "zod";
import { getChatRoomFormQuestions } from "./chat-room-form-script";

export const ages = getChatRoomFormQuestions("")[2].choices!;
const limits = { name: 50, job: 50, sideJob: 50, question: 500 };
const keys = ["name", "job", "ages", "sideJob", "question", "consent"] as const;
export function surveyQuestions(courseName: string) {
  return getChatRoomFormQuestions(courseName).map((question, i) => {
    const key = keys[i];
    return { ...question, key, type: key === "ages" ? "radio" as const : question.type,
      maxLength: key === "ages" || key === "consent" ? undefined : limits[key] };
  });
}
const text = (limit: number) => z.string().max(limit).trim().min(1).refine(value => !value.includes("\0"));
export const submissionSchema = z.strictObject({
  submissionId: z.uuid(),
  answers: z.strictObject({
    name: text(limits.name),
    job: text(limits.job),
    ages: z.array(z.enum(ages)).length(1),
    sideJob: text(limits.sideJob),
    question: text(limits.question),
    consent: z.literal(true),
  }),
});
export type Answer = z.infer<typeof submissionSchema>["answers"];
export type Survey = {
  token: string; title: string; accepting: boolean; revision: number;
  previous_form: string | null; previous_sheet: string | null;
  form_short_url: string | null; answers_short_url: string | null;
};

export function surveyOrigin(request: Request) {
  return process.env.NODE_ENV === "development" ? new URL(request.url).origin
    : "https://" + (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "bizup-dashboard.vercel.app");
}

export function surveyUrls(origin: string, courseId: string, token: string) {
  return {
    pre_question_form_link: origin + "/survey/" + token,
    pre_question_responses_link: origin + "/services/course-operations/" + courseId + "/chat-room-info/responses",
  };
}

export function surveyDraft<T extends {questionFormUrl: string; responseSheetUrl: string; noticeOverride?: string | null}>(
  draft: T, origin: string, courseId: string, token: string,
) {
  const urls = surveyUrls(origin, courseId, token);
  const questionFormUrl = urls.pre_question_form_link;
  const old = draft.questionFormUrl.trim() || "[사전질문 설문 링크]";
  let noticeOverride = draft.noticeOverride;
  if (noticeOverride && old !== questionFormUrl) {
    noticeOverride = noticeOverride.replaceAll(old, questionFormUrl).replaceAll("[사전질문 설문 링크]", questionFormUrl);
    if (!noticeOverride.includes(questionFormUrl)) noticeOverride += "\n\n❓사전 질문 접수\n" + questionFormUrl;
  }
  return { ...draft, questionFormUrl,
    responseSheetUrl: urls.pre_question_responses_link,
    noticeOverride,
  };
}
