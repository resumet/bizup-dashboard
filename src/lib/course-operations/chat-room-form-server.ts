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

const redeploy = "Apps Script에서 공용 코드를 저장한 뒤 ‘배포 → 배포 관리 → 수정(연필) → 새 버전 → 배포’를 선택해 주세요.";
const checkAccess = "Apps Script 웹 앱에서 실행 사용자를 ‘나’, 액세스 권한을 ‘모든 사용자’로 설정하고 배포해 주세요.";

async function readScriptReply(response: Response): Promise<unknown> {
  if (response.status === 401 || response.status === 403) throw new CourseChatFormScriptError("Google에서 접근을 거부했습니다. " + checkAccess);
  if (response.status === 404 || response.status === 410) throw new CourseChatFormScriptError("해당 Google 웹 앱 배포를 찾을 수 없습니다. ‘배포 관리’에서 현재 웹 앱 URL을 복사해 주세요.");
  if (!response.ok) throw new CourseChatFormScriptError("Google 설문 웹 앱에 연결하지 못했습니다. 웹 앱 배포 상태와 접근 권한을 확인해 주세요.");
  const body = (await response.text()).trim();
  try {
    return JSON.parse(body);
  } catch {
    // Recognize Google's error pages without returning their content or account information.
    if (body.startsWith("<")) {
      const page = body.slice(0, 80_000);
      if (/doPost/i.test(page) && /function not found|함수[^<>\n]{0,40}찾을 수 없/i.test(page)) {
        throw new CourseChatFormScriptError("배포된 코드에서 doPost 함수를 찾을 수 없습니다. ‘공용 코드 복사’로 Code.gs의 내용을 교체해 주세요. " + redeploy);
      }
      if (/id=["'](?:gaia_loginform|identifierId)["']|<title[^>]*>\s*(?:Sign in|로그인)\s*[-–]/i.test(page)) {
        throw new CourseChatFormScriptError("Google 로그인 화면이 열려 연결을 확인하지 못했습니다. " + checkAccess);
      }
      if (/Authorization is required to perform that action|이 작업을 수행하려면 승인이 필요/i.test(page)) {
        throw new CourseChatFormScriptError("Google에서 스크립트 실행 승인을 요청했습니다. 운영 계정으로 Apps Script를 열어 배포 권한을 승인해 주세요.");
      }
      throw new CourseChatFormScriptError("Google 웹 앱이 연결 결과 대신 웹페이지를 반환했습니다. 입력한 URL이 공용 코드의 배포 주소인지 확인해 주세요. " + redeploy);
    }
    throw new CourseChatFormScriptError("Google 웹 앱에서 연결 결과를 읽을 수 없습니다. " + redeploy);
  }
}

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
        throw new CourseChatFormScriptError("웹 앱 접근 권한과 배포 주소를 확인해 주세요. " + checkAccess);
      }
      response = await fetch(url, { method: "GET", redirect: "error", cache: "no-store", signal });
    }
    const result = await readScriptReply(response);
    const envelope = z.object({ ok: z.boolean(), code: z.string().optional() }).safeParse(result);
    if (!envelope.success) throw new CourseChatFormScriptError("배포된 웹 앱이 비즈업 공용 코드의 응답을 반환하지 않았습니다. " + redeploy);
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

// Apps Script can return a Workspace-specific /a/domain/ URL or an account-specific /u/0/ URL.
// Both identify the same document; store the account-independent path for sharing.
function canonicalGoogleDocumentUrl(value: string) {
  if (!URL.canParse(value) || /[\s\\]/u.test(value)) return "";
  const url = new URL(value);
  if (url.origin !== "https://docs.google.com" || url.username || url.password) return "";
  url.pathname = url.pathname.replace(/^\/(?:a\/[\w.-]+\/)?(forms|spreadsheets)\/(?:u\/\d+\/)?/u, "/$1/");
  url.searchParams.delete("authuser");
  return url.href;
}

function googleDocumentPathShape(value: unknown) {
  if (typeof value !== "string" || value.length > 2000 || !URL.canParse(value)) return "missing-or-invalid";
  const url = new URL(value);
  if (url.origin !== "https://docs.google.com" || url.username || url.password) return "other-origin";
  // Emit only known routing words. IDs, Workspace domains, query strings, and fragments stay private.
  const routingWords = new Set(["a", "forms", "spreadsheets", "spreadsheet", "u", "d", "e", "ccc", "viewform", "edit"]);
  return "/" + url.pathname.split("/").filter(Boolean).slice(0, 12)
    .map((segment, index, path) => path[index - 1] !== "a" && routingWords.has(segment) ? segment : "*").join("/");
}

const documentUrl = z.string().trim().max(2000).transform(canonicalGoogleDocumentUrl);
const scriptResult = z.object({
  respondentUrl: documentUrl.pipe(z.string().regex(/^https:\/\/docs\.google\.com\/forms\/d\/(?:e\/)?[\w-]+\/viewform\/?(?:[?#].*)?$/u))
    .refine(value => !getQuestionFormUrlError(value)),
  shortRespondentUrl: z.unknown().optional().transform(value => {
    if (typeof value !== "string" || value.length > 2000) return null;
    const match = /^https?:\/\/(forms\.gle\/[\w-]+|goo\.gl\/forms\/[\w-]+)\/?(?:[?#][^\s\\]*)?$/u.exec(value);
    return match ? `https://${match[1]}` : null;
  }),
  responseSheetUrl: documentUrl.pipe(z.string().regex(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+(?:\/edit)?\/?(?:[?#].*)?$/u)),
  formTitle: z.string().nullish(),
  formIntroduction: z.string().max(MAX_FORM_INTRODUCTION_LENGTH),
});

export async function generateCourseChatForm(config: ScriptConfig, input: FormInput) {
  const requestedTitle = input.formTitle ?? input.courseName + " 사전질문";
  const result = await callScript(config, {
    action: "generate", courseId: input.courseId, title: requestedTitle,
    description: input.formIntroduction, questions: getChatRoomFormQuestions(input.courseName),
  });
  const parsed = scriptResult.safeParse(result);
  if (!parsed.success) {
    const labels: Record<string, string> = { respondentUrl: "참가자용 원본 주소", responseSheetUrl: "운영자용 응답 시트 주소", formTitle: "설문 제목", formIntroduction: "설문 안내문" };
    const raw = result as Record<string, unknown>;
    const issues = parsed.error.issues.map(issue => {
      const field = String(issue.path[0]);
      const urlField = field === "respondentUrl" || field === "responseSheetUrl";
      return { field, reason: issue.code, ...(urlField && { shape: googleDocumentPathShape(raw[field]) }) };
    });
    console.warn("Google 설문 생성 응답 검증 실패", issues);
    const fields = [...new Set(issues.map(({ field }) => labels[field] ?? "필수 항목"))];
    throw new CourseChatFormScriptError(`Google 설문 생성 결과에서 ${fields.join(", ")}의 응답 형식을 확인하지 못했습니다. 운영 계정의 Apps Script 실행 기록에서 해당 항목을 확인해 주세요.`);
  }
  const { formTitle, formIntroduction, respondentUrl, shortRespondentUrl, responseSheetUrl } = parsed.data;
  return { formTitle: formTitle?.trim() ? formTitle : requestedTitle, formIntroduction, links: { respondentUrl, shortRespondentUrl, responseSheetUrl } };
}

export function sameChatRoomDraft(a: ChatRoomInfoDraft, b: ChatRoomInfoDraft) {
  return a.questionFormUrl === b.questionFormUrl && a.responseSheetUrl === b.responseSheetUrl &&
    a.highlights === b.highlights && a.formIntroduction === b.formIntroduction;
}
