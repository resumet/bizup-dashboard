import "server-only";
import { loadShortUrlApiKey } from "@/lib/admin/short-url-key";
import { z } from "zod";
import { courseFieldLinkRequest, existingShortLinkSchema, reviewTokenSchema, shortLinkTypesSchema, shortLinkResultSchema, type CourseFieldLinkRequest, type ExistingShortLink } from "./model";
import { FREE_CHAT_TYPE_KEY } from "./types";

export class ShortLinkError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export class DuplicateDestinationError extends ShortLinkError {
  constructor(
    public readonly reviewToken: string,
    public readonly existingLinks: ExistingShortLink[],
    public readonly existingCount: number | null,
    public readonly reviewExpiresAt: string | undefined,
    changed: boolean,
  ) {
    super(changed ? "기존 주소 목록이 변경되었습니다. 다시 선택해 주세요." : "같은 목적지의 짧은 주소가 이미 있습니다.", 409);
  }
}

const duplicateGroup = z.object({
  input_row_ids: z.array(z.string()).optional(),
  existing_count: z.number().int().nonnegative().optional(),
  existing_links: z.array(z.unknown()).optional(),
});

function duplicateDestination(details: unknown, changed: boolean) {
  const parsed = z.object({
    review_token: reviewTokenSchema,
    expires_at: z.iso.datetime().optional().catch(undefined),
    duplicate_groups: z.array(duplicateGroup).optional(),
  }).safeParse(details);
  if (!parsed.success) return new ShortLinkError("짧은 주소 서비스의 중복 확인 응답이 올바르지 않습니다.");
  const { review_token, expires_at, duplicate_groups: groups = [] } = parsed.data;
  const group = groups.find(item => item.input_row_ids?.includes("single"))
    ?? (groups.length === 1 && !groups[0].input_row_ids ? groups[0] : undefined);
  const links = new Map<string, ExistingShortLink>();
  for (const row of group?.existing_links ?? []) {
    if (!row || typeof row !== "object") continue;
    const entry = row as Record<string, unknown>;
    const link = existingShortLinkSchema.safeParse({
      shortUrl: entry.short_url, name: entry.name, courseName: entry.course_name, status: entry.status,
    });
    if (link.success) links.set(link.data.shortUrl, link.data);
  }
  return new DuplicateDestinationError(review_token, [...links.values()], group?.existing_count ?? null, expires_at, changed);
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
const slotMessages: Record<string, string> = {
  ...messages,
  INSUFFICIENT_SCOPE: "BIZUP.im API 키에 주소 수정 권한(links:update)이 필요합니다.",
  SLOT_EMPTY: "현재 무료단톡방1이 유튜브 라이브로 연결되어 있습니다. BIZUP.im에서 연결 대상을 바꾼 후 주소를 삭제해 주세요.",
  UNKNOWN_SLOT: "BIZUP.im의 무료단톡방1에 유튜브 라이브 항목이 없습니다.",
  LINK_NOT_SWITCHABLE: "BIZUP.im의 무료단톡방1이 전환형 링크인지 확인해 주세요.",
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

type ProviderWrite = { method: "POST" | "PUT"; body: Record<string, unknown>; idempotencyKey?: string };

async function providerRequest(path: string, key: string, dependencies: Dependencies, write?: ProviderWrite) {
  try {
    return await dependencies.request(`https://bizup.im/api/v1/${path}`, {
      method: write?.method ?? "GET",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(write?.idempotencyKey ? { "Idempotency-Key": write.idempotencyKey } : {}) },
      body: write ? JSON.stringify(write.body) : undefined,
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    });
  } catch { throw new ShortLinkError("짧은 주소 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."); }
}

function providerError(status: number, code: unknown, errorMessages = messages) {
  const message = typeof code === "string" && Object.hasOwn(errorMessages, code) ? errorMessages[code] : "짧은 주소 서비스 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.";
  return new ShortLinkError(message, [409, 422, 429].includes(status) ? status : 502);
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

const youtubeDestination = courseFieldLinkRequest.shape.destination_url.nullable();
const slotInput = z.object({ course_id: courseFieldLinkRequest.shape.course_id, destination_url: youtubeDestination });
const slotState = z.object({
  data: z.object({
    course_id: courseFieldLinkRequest.shape.course_id,
    type_key: z.literal(FREE_CHAT_TYPE_KEY),
    slots: z.array(z.object({ key: z.string(), destination_url: youtubeDestination })),
  }),
});

function urlHref(value: string | null) {
  return value === null ? null : new URL(value).href;
}

export async function setFreeChatYoutubeSlot(courseId: string, destinationUrl: string | null, dependencies = defaultDependencies): Promise<"updated" | "not-issued"> {
  const input = slotInput.safeParse({ course_id: courseId, destination_url: destinationUrl });
  if (!input.success) throw new ShortLinkError("강의 또는 유튜브 라이브 주소를 확인해 주세요.", 400);
  const response = await providerRequest("short-links/slots", await readKey(dependencies), dependencies, {
    method: "PUT", body: { ...input.data, type_key: FREE_CHAT_TYPE_KEY, slot: "youtube" },
  });
  const body = await response.json().catch(() => null);
  if (response.status === 404 && body?.error?.code === "NOT_FOUND") return "not-issued";
  if (response.status !== 200) throw providerError(response.status, body?.error?.code, slotMessages);
  const state = slotState.safeParse(body);
  const slot = state.success && state.data.data.course_id.toLowerCase() === courseId.toLowerCase()
    && state.data.data.slots.find(item => item.key === "youtube");
  if (!slot || urlHref(slot.destination_url) !== urlHref(input.data.destination_url)) {
    throw new ShortLinkError("BIZUP.im 응답에서 저장된 유튜브 라이브 주소를 확인할 수 없습니다.");
  }
  return "updated";
}

const issueInput = courseFieldLinkRequest.safeExtend({ name: z.string().trim().min(1).max(120), youtubeUrl: youtubeDestination.optional() });

function issuedLink(shortUrl: unknown, existing: boolean) {
  const result = shortLinkResultSchema.safeParse({ short_url: shortUrl, existing });
  if (!result.success) throw new ShortLinkError("짧은 주소 서비스의 응답이 올바르지 않습니다.");
  return result.data;
}

export async function createShortLink(input: CourseFieldLinkRequest & { name: string; youtubeUrl?: string | null }, dependencies = defaultDependencies) {
  const parsed = issueInput.safeParse(input);
  if (!parsed.success) throw new ShortLinkError("강의, 링크 항목, 연결 주소와 이름을 확인해 주세요.", 400);
  const { course_id, field, name, destination_url, idempotencyKey, reviewToken, youtubeUrl } = parsed.data;
  const freeChat = field === "freeKakaoRoom1ShortLink";
  if (freeChat && reviewToken) throw new ShortLinkError("무료단톡방1 발급 요청에 중복 확인 토큰을 사용할 수 없습니다.", 400);
  const key = await readKey(dependencies);
  if (freeChat) {
    const types = await readTypes(key, dependencies);
    const type = types.find(item => item.key === FREE_CHAT_TYPE_KEY);
    if (!type) throw new ShortLinkError(messages.UNKNOWN_LINK_TYPE, 422);
    if (!type.slots?.some(slot => slot.key === "chat")) throw new ShortLinkError("BZUP Link의 free_chat 전환형 유형에 chat 슬롯이 없습니다. 관리자에게 문의해 주세요.", 422);

    // The provider returns an existing course link even after this type becomes inactive.
    const response = await providerRequest("short-links", key, dependencies, {
      method: "POST", idempotencyKey,
      body: { course_id, type_key: type.key, name, slot_urls: { chat: destination_url, youtube: youtubeUrl ?? null, zoom: null } },
    });
    const body = await response.json().catch(() => null);
    if (response.status === 201) return issuedLink(body?.short_url, false);
    if (response.status === 409 && body?.error?.code === "LINK_TYPE_EXISTS") return issuedLink(body.error.details?.short_url, true);
    throw providerError(response.status, body?.error?.code);
  }

  const response = await providerRequest("links", key, dependencies, {
    method: "POST", idempotencyKey, body: {
      course_id, name, destination_url, external_ref: `bizup-dashboard:${course_id}:${field}`,
      ...(reviewToken ? { review_token: reviewToken, duplicate_decision: "create_new" } : {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (response.status === 201) return issuedLink(body?.data?.short_url, false);
  if (response.status === 409 && (body?.error?.code === "DUPLICATE_DESTINATION" || body?.error?.code === "DUPLICATE_REVIEW_CHANGED")) {
    throw duplicateDestination(body.error.details, body.error.code === "DUPLICATE_REVIEW_CHANGED");
  }
  throw providerError(response.status, body?.error?.code);
}
