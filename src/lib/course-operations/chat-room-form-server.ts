import "server-only";

import { createHmac } from "node:crypto";
import { z } from "zod";
import { getChatRoomFormQuestions } from "./chat-room-form-script";
import { getQuestionFormUrlError, MAX_FORM_INTRODUCTION_LENGTH, type ChatRoomInfoDraft } from "./chat-room-info";

type ScriptConfig = { url: string; secret: string };
type FormInput = { courseId: string; courseName: string; formTitle?: string; formIntroduction: string };

export class CourseChatFormScriptError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export function validCourseChatFormScriptUrl(value: string) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/u.test(value);
}

const invalidReply = () => new CourseChatFormScriptError("Google 설문 웹 앱의 응답 형식을 확인해 주세요. 최신 공용 코드를 배포한 후 다시 시도해 주세요.");

async function callScript(config: ScriptConfig, fields: { action: "ping" } | {
  action: "generate"; courseId: string; title: string; description: string; questions: ReturnType<typeof getChatRoomFormQuestions>;
}) {
  if (!validCourseChatFormScriptUrl(config.url) || config.secret.length < 32) {
    throw new CourseChatFormScriptError("Google 설문 웹 앱의 배포 주소와 연결 키를 확인해 주세요.", 503);
  }
  const payload = JSON.stringify({ ...fields, timestamp: Date.now() });
  const signature = createHmac("sha256", config.secret).update(payload, "utf8").digest("hex");
  const signal = AbortSignal.timeout(45_000);
  try {
    let response = await fetch(config.url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload, signature }), redirect: "manual", cache: "no-store", signal,
    });
    if (response.status === 302 || response.status === 303) {
      // Apps Script ContentService serves results through a one-time Google URL.
      const location = response.headers.get("location");
      const url = location && URL.canParse(location) ? new URL(location) : null;
      if (!url || url.origin !== "https://script.googleusercontent.com" || url.username || url.password) {
        throw new CourseChatFormScriptError("웹 앱 접근 권한과 배포 주소를 확인해 주세요. 서버에서 로그인 없이 호출할 수 있어야 합니다.");
      }
      response = await fetch(url, { method: "GET", redirect: "error", cache: "no-store", signal });
    }
    if (!response.ok) throw new CourseChatFormScriptError("Google 설문 웹 앱에 연결하지 못했습니다. 웹 앱 배포 상태와 접근 권한을 확인해 주세요.");
    const result: unknown = await response.json().catch(() => null);
    const envelope = z.object({ ok: z.boolean(), code: z.string().optional() }).safeParse(result);
    if (!envelope.success) throw invalidReply();
    if (!envelope.data.ok) {
      if (envelope.data.code === "UNAUTHORIZED") throw new CourseChatFormScriptError("대시보드와 Apps Script에 등록한 연결 키가 같은지 확인해 주세요.");
      throw new CourseChatFormScriptError("Google 설문 웹 앱에서 요청을 처리하지 못했습니다. 운영 계정의 Apps Script 실행 기록을 확인하고 다시 시도해 주세요.");
    }
    return result;
  } catch (error) {
    if (error instanceof CourseChatFormScriptError) throw error;
    if (signal.aborted) throw new CourseChatFormScriptError("Google 설문 웹 앱의 응답이 지연되고 있습니다. 같은 강의에서 다시 시도해 주세요.", 504);
    throw new CourseChatFormScriptError("Google 설문 웹 앱에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export async function pingCourseChatFormScript(config: ScriptConfig) {
  await callScript(config, { action: "ping" });
}

const scriptResult = z.object({
  respondentUrl: z.string().max(2000).regex(/^https:\/\/docs\.google\.com\/forms\//u),
  shortRespondentUrl: z.string().max(2000).regex(/^https?:\/\/(?:forms\.gle\/[\w-]+|goo\.gl\/forms\/[\w-]+)\/?$/u).nullable(),
  responseSheetUrl: z.string().max(2000).regex(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+(?:\/edit)?\/?(?:[?#].*)?$/u),
  formTitle: z.string().min(1),
  formIntroduction: z.string().max(MAX_FORM_INTRODUCTION_LENGTH),
});

export async function generateCourseChatForm(config: ScriptConfig, input: FormInput) {
  const result = await callScript(config, {
    action: "generate", courseId: input.courseId, title: input.formTitle ?? input.courseName + " 사전질문",
    description: input.formIntroduction, questions: getChatRoomFormQuestions(input.courseName),
  });
  const parsed = scriptResult.safeParse(result);
  if (!parsed.success || getQuestionFormUrlError(parsed.data.respondentUrl)) throw invalidReply();
  const { formTitle, formIntroduction, respondentUrl, shortRespondentUrl, responseSheetUrl } = parsed.data;
  return { formTitle, formIntroduction, links: { respondentUrl, shortRespondentUrl: shortRespondentUrl?.replace(/^http:/u, "https:") ?? null, responseSheetUrl } };
}

export function sameChatRoomDraft(a: ChatRoomInfoDraft, b: ChatRoomInfoDraft) {
  return a.questionFormUrl === b.questionFormUrl && a.responseSheetUrl === b.responseSheetUrl &&
    a.highlights === b.highlights && a.formIntroduction === b.formIntroduction;
}
