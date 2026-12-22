import { z } from "zod";
import { getChatRoomFormQuestions } from "./chat-room-form-script";

export const ages = getChatRoomFormQuestions("")[2].choices!;
const text = (limit: number) => z.string().trim().min(1).max(limit).refine(value => !value.includes("\0"));
export const submissionSchema = z.strictObject({
  submissionId: z.uuid(),
  answers: z.strictObject({
    name: z.string().trim().max(80).refine(value => !value.includes("\0")),
    job: text(200),
    ages: z.array(z.enum(ages)).min(1).max(ages.length).refine(a => new Set(a).size === a.length),
    sideJob: text(500),
    question: text(3000),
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
