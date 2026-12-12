import { z } from "zod";

const draftFields = z.strictObject({
  questionFormUrl: z.string(),
  responseSheetUrl: z.string(),
  highlights: z.string(),
  formIntroduction: z.string().nullable().optional(),
  noticeOverride: z.string().nullable().optional(),
});
type ChatRoomInfoRequestDraft = z.infer<typeof draftFields>;
export type ChatRoomInfoDraft = ChatRoomInfoRequestDraft & { formIntroduction: string | null };
export const MAX_FORM_INTRODUCTION_LENGTH = 4000;
export const MAX_CHAT_ROOM_NOTICE_LENGTH = 20_000;

const changeFields = z.strictObject({ draft: draftFields, original: draftFields });
function hasMatchingDraftFields({ draft, original }: z.infer<typeof changeFields>) {
  return (draft.formIntroduction === undefined) === (original.formIntroduction === undefined) &&
    (draft.noticeOverride === undefined) === (original.noticeOverride === undefined);
}
export const chatRoomInfoChangeSchema = changeFields.refine(hasMatchingDraftFields);
export const chatRoomFormCreateSchema = changeFields.extend({ formTitle: z.string().trim().min(1).max(200).optional() })
  .refine(hasMatchingDraftFields);

export function chatRoomInfoFromCourse(row: {
  pre_question_form_link: string | null;
  pre_question_responses_link: string | null;
  chat_room_highlights: string;
  pre_question_form_introduction: string | null;
  chat_room_notice_override: string | null;
}, includeNoticeOverride = true): ChatRoomInfoDraft {
  return {
    questionFormUrl: row.pre_question_form_link ?? "",
    responseSheetUrl: row.pre_question_responses_link ?? "",
    highlights: row.chat_room_highlights,
    formIntroduction: row.pre_question_form_introduction,
    ...(includeNoticeOverride && { noticeOverride: row.chat_room_notice_override }),
  };
}

export function sameChatRoomDraft(a: ChatRoomInfoRequestDraft, b: ChatRoomInfoRequestDraft) {
  return a.questionFormUrl === b.questionFormUrl && a.responseSheetUrl === b.responseSheetUrl &&
    a.highlights === b.highlights && a.formIntroduction === b.formIntroduction && a.noticeOverride === b.noticeOverride;
}

function validAddress(value: string) {
  if (value.length > 2000 || !/^https?:\/\//iu.test(value) || /\s/u.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

export function getQuestionFormUrlError(value: string, responseSheetUrl = "") {
  const address = value.trim();
  if (!address) return null;
  const url = validAddress(address);
  if (!url) return "사전질문 폼에 유효한 http 또는 https 주소를 입력해 주세요.";
  const sheet = validAddress(responseSheetUrl.trim());
  if (sheet) {
    sheet.hash = "";
    url.hash = "";
    if (url.href === sheet.href) return "사전질문 폼과 운영자용 응답 시트에 서로 다른 주소를 입력해 주세요.";
  }
  const host = url.hostname.replace(/\.$/u, "");
  if (["drive.google.com", "sheets.google.com"].includes(host) || url.searchParams.has("edit2") ||
    (host === "docs.google.com" && !/\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/u.test(url.pathname))) {
    return "사전질문 폼에 응답자가 제출할 수 있는 설문 링크를 입력해 주세요.";
  }
  return null;
}

export function getChatRoomNoticeError(notice: string | null | undefined) {
  if (notice == null) return null;
  if (!notice.trim()) return "단톡방 안내문을 입력하거나 자동 안내문으로 되돌려 주세요.";
  if (notice.length > MAX_CHAT_ROOM_NOTICE_LENGTH) return "단톡방 안내문은 20,000자 이하로 입력해 주세요.";
  return null;
}

export function getChatRoomInfoError(draft: ChatRoomInfoRequestDraft) {
  const formError = getQuestionFormUrlError(draft.questionFormUrl, draft.responseSheetUrl);
  if (formError) return formError;
  const sheet = draft.responseSheetUrl.trim();
  if (sheet) {
    const url = validAddress(sheet);
    if (!url) return "응답 시트에 유효한 http 또는 https 주소를 입력해 주세요.";
    if (url.hostname === "forms.gle" || (url.hostname === "docs.google.com" && /\/forms\//u.test(url.pathname))) {
      return "응답 시트에 응답이 기록되는 스프레드시트 주소를 입력해 주세요.";
    }
  }
  if (draft.highlights.length > 4000) return "특강 내용은 4,000자 이하로 입력해 주세요.";
  if (draft.formIntroduction && draft.formIntroduction.length > MAX_FORM_INTRODUCTION_LENGTH) {
    return "설문 상단 안내문은 4,000자 이하로 입력해 주세요.";
  }
  return getChatRoomNoticeError(draft.noticeOverride);
}
