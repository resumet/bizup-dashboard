import "server-only";
import { loadShortUrlApiKey } from "@/lib/admin/short-url-key";
import { shortLinkInputSchema, shortLinkTypesSchema, shortLinkResultSchema, type ShortLinkInput } from "./model";
import { CHAT_SHORT_LINKS, FIELD_SHORT_LINKS, FREE_CHAT_TYPE_KEY, findShortLinkType, type CourseShortLinkRequestField } from "./types";

export class ShortLinkError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

const messages: Record<string, string> = {
  INVALID_API_KEY: "짧은 주소 API 키가 올바르지 않습니다. 관리자 설정에서 확인해 주세요.",
  INSUFFICIENT_SCOPE: "API 키에 짧은 주소 생성 권한이 없습니다.",
  COURSE_REQUIRED: "짧은 주소 서비스에 등록되지 않은 강의입니다. BZUP Link 강의 관리에서 강의정보 가져오기로 먼저 추가해 주세요.",
  INVALID_DESTINATION_URL: "연결 주소 형식이 올바르지 않습니다.",
  FORBIDDEN_DESTINATION: "허용되지 않는 연결 주소입니다.",
  COURSE_NOT_ACTIVE: "종료된 강의는 짧은 주소를 발급할 수 없습니다.",
  VALIDATION_ERROR: "짧은 주소의 유형, 연결 주소 또는 이름을 확인해 주세요.",
  RATE_LIMITED: "요청이 많습니다. 잠시 후 다시 시도해 주세요.",
  UNKNOWN_LINK_TYPE: "등록되지 않은 짧은 주소 유형입니다. BZUP Link 운영자에게 확인해 주세요.",
  LINK_TYPE_INACTIVE: "비활성화된 짧은 주소 유형은 새로 발급할 수 없습니다.",
  IDEMPOTENCY_KEY_REUSED: "다른 요청에 사용된 재시도 키입니다. 새 요청으로 다시 시도해 주세요.",
};
type Dependencies = { request: typeof fetch; loadKey: () => Promise<string | null> };
const defaultDependencies: Dependencies = { request: (...args) => fetch(...args), loadKey: async () => process.env.BZUP_API_KEY?.trim() || await loadShortUrlApiKey() };

async function readKey(dependencies: Dependencies) {
  let key: string | null;
  try { key = await dependencies.loadKey(); }
  catch { throw new ShortLinkError("API 키를 읽을 수 없습니다. 관리자 설정에서 다시 저장해 주세요.", 503); }
  if (!key) throw new ShortLinkError("관리자 설정에서 짧은 주소 발급 API 키를 먼저 등록해 주세요.", 503);
  return key;
}

type ProviderInput = Omit<ShortLinkInput, "destination_url"> & { destination_url?: string; slot_urls?: { chat: string; youtube: null; zoom: null } };
async function providerRequest(path: string, key: string, dependencies: Dependencies, body?: ProviderInput, idempotencyKey?: string) {
  try {
    return await dependencies.request(`https://bizup.im/api/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    });
  } catch { throw new ShortLinkError("짧은 주소 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."); }
}

function providerError(status: number, code: unknown) {
  const message = typeof code === "string" && Object.hasOwn(messages, code) ? messages[code] : "짧은 주소 서비스 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.";
  return new ShortLinkError(message, status === 429 ? 429 : 502);
}

async function readTypes(key: string, dependencies: Dependencies) {
  const response = await providerRequest("short-link-types", key, dependencies);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw providerError(response.status, body?.error?.code);
  const parsed = shortLinkTypesSchema.safeParse(body);
  if (!parsed.success) throw new ShortLinkError("짧은 주소 유형 목록 응답이 올바르지 않습니다.");
  return parsed.data.types;
}

export async function listShortLinkTypes(dependencies = defaultDependencies) {
  return readTypes(await readKey(dependencies), dependencies);
}

type CourseFieldLinkInput = Omit<ShortLinkInput, "type_key"> & { field: CourseShortLinkRequestField; type_key?: never; idempotencyKey?: string };
export async function createShortLink(input: ShortLinkInput | CourseFieldLinkInput, dependencies = defaultDependencies) {
  const payload = "field" in input ? shortLinkInputSchema.omit({ type_key: true }).safeParse({
    course_id: input.course_id, name: input.name, destination_url: input.destination_url,
  }) : shortLinkInputSchema.safeParse(input);
  if (!payload.success) throw new ShortLinkError("강의 UUID, 유형 식별자, 연결 주소와 이름을 확인해 주세요.", 400);
  const key = await readKey(dependencies);
  const types = await readTypes(key, dependencies);
  let typeKey: string;
  const freeChat = "field" in input && input.field === "freeKakaoRoom1ShortLink";
  if (freeChat) {
    const type = types.find(item => item.key === FREE_CHAT_TYPE_KEY);
    if (!type) throw new ShortLinkError(messages.UNKNOWN_LINK_TYPE, 422);
    if (!type.slots?.some(slot => slot.key === "chat")) throw new ShortLinkError("BZUP Link의 free_chat 전환형 유형에 chat 슬롯이 없습니다. 관리자에게 문의해 주세요.", 422);
    typeKey = type.key;
  } else if ("field" in input) {
    const { label } = FIELD_SHORT_LINKS[input.field];
    const matches = types.filter(item => item.label === label);
    if (matches.length !== 1 || !matches[0].active || matches[0].slots?.length || findShortLinkType(matches[0].key)) {
      throw new ShortLinkError(`BZUP Link 운영자에게 ‘${label}’ 전용 유형을 단일 주소 유형으로 하나만 등록하고 활성화해 달라고 요청해 주세요.`, 422);
    }
    typeKey = matches[0].key;
  } else {
    const type = types.find(item => item.key === input.type_key);
    if (!type) throw new ShortLinkError(messages.UNKNOWN_LINK_TYPE, 422);
    if (type.key === FREE_CHAT_TYPE_KEY || Object.values(CHAT_SHORT_LINKS).some(chat => chat.label === type.label)) {
      throw new ShortLinkError("무료단톡방의 단축주소 발급 버튼을 사용해 주세요.", 400);
    }
    if (!findShortLinkType(type.key) && Object.values(FIELD_SHORT_LINKS).some(field => field.label === type.label)) {
      throw new ShortLinkError("해당 링크 행의 단축주소 발급 버튼을 사용해 주세요.", 400);
    }
    if (type.slots?.length) throw new ShortLinkError("전환형 유형은 단일 주소로 발급할 수 없습니다.", 422);
    typeKey = type.key;
  }
  // Inactive types may have an existing link: the provider decides between 409 and 422.
  const providerInput: ProviderInput = freeChat ? {
    course_id: payload.data.course_id, type_key: typeKey, name: payload.data.name,
    slot_urls: { chat: payload.data.destination_url, youtube: null, zoom: null },
  } : { ...payload.data, type_key: typeKey };
  const response = await providerRequest("short-links", key, dependencies, providerInput, "field" in input ? input.idempotencyKey : undefined);
  const body = await response.json().catch(() => null);
  const existing = response.status === 409 && body?.error?.code === "LINK_TYPE_EXISTS";
  if (response.status === 201 || existing) {
    const result = shortLinkResultSchema.safeParse({ short_url: existing ? body?.error?.details?.short_url : body?.short_url, existing });
    if (!result.success) throw new ShortLinkError("짧은 주소 서비스의 응답이 올바르지 않습니다.");
    return result.data;
  }
  throw providerError(response.status, body?.error?.code);
}
