export const variants = ["domestic", "google"] as const;
export type Variant = typeof variants[number];
export type PublicLandingSummary = { courseId: string; name: string; variant: Variant; freeWebinarAt: string | null };
export function isVariant(value: unknown): value is Variant {
  return value === "google" || value === "domestic";
}
export const variantLabel = { google: "구글 전용", domestic: "국내매체용" };
export const paidChannel = "ownpaid";
export const paidMedia = { google: "google", kakao: "f8eeLc", naver: "BOWshA" } as const;
export type PaidSource = keyof typeof paidMedia;
export const paidSources: Record<Variant, PaidSource[]> = { google: ["google"], domestic: ["kakao", "naver"] };
export function paidLinkQuery(source: PaidSource) {
  return new URLSearchParams({ channel: paidChannel, media: paidMedia[source] });
}
export const sourceLabel: Record<string, string> = { google: "구글", naver: "네이버", kakao: "카카오", unknown: "미확인" };
export const consentVersion = "2026-12-13-v1";
export const marketingText = "비즈업클래스가 이름과 전화번호를 강의·이벤트 안내에 이용하고 문자·카카오톡으로 광고성 정보를 보내는 데 동의합니다. 동의는 선택이며 철회할 수 있습니다.";
export function attribution(variant: Variant, query: URLSearchParams) {
  const campaign = (query.get("channel") || "").slice(0, 160);
  const placement = (query.get("media") || "").slice(0, 160);
  const source = campaign === paidChannel ? paidSources[variant].find(key => paidMedia[key] === placement) : undefined;
  return { source: source ?? "unknown", medium: campaign === paidChannel ? "paid" : "", campaign, placement } as const;
}

export function signupBase(input?: string | null) {
  if (!input || input.length > 2048) return "";
  try {
    const url = new URL(input.trim());
    if (!["https://www.bizupclass.com","https://bizupclass.com"].includes(url.origin) ||
      url.username || url.password || !/^\/free-courses\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\/?$/i.test(url.pathname)) return "";
    for (const key of ["channel","media","auto_click"]) url.searchParams.delete(key);
    return url.href;
  } catch { return ""; }
}

export function signupSource(variant: Variant, preferred?: string | null, tracking?: URLSearchParams): PaidSource {
  const incoming = tracking && attribution(variant, tracking).source;
  if (incoming && incoming !== "unknown") return incoming;
  return paidSources[variant].find(source => source === preferred) ?? (variant === "google" ? "google" : "naver");
}

export function signupLink(input: string, source: PaidSource) {
  const base = signupBase(input);
  if (!base) return "";
  const url = new URL(base);
  paidLinkQuery(source).forEach((value,key)=>url.searchParams.set(key,value));
  url.searchParams.set("auto_click","true");
  return url.href;
}

export function landingTrackingQuery(query: Record<string, string | string[] | undefined>) {
  const tracking = new URLSearchParams();
  for (const key of ["channel", "media"]) {
    const value = query[key];
    if (typeof value === "string" && value) tracking.set(key, value.slice(0, 160));
  }
  return tracking;
}
export function landingPath(courseId: string, variant: Variant) {
  return `/public/ad-landings/${courseId}/${variant}`;
}
export function freeChatUrl(link: string | null | undefined) {
  if (!link?.trim() || link.length > 1000) return "";
  try {
    const url = new URL(link.trim());
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      ["bizup.im", "m.site.naver.com"].includes(url.hostname) && url.pathname !== "/" ? url.href : "";
  } catch { return ""; }
}
export function isLandingImageUrl(url: string, folderUrl: string) {
  return url.startsWith(folderUrl) && /^[0-9a-f-]{36}\.(?:webp|gif|jpeg|png)$/.test(url.slice(folderUrl.length));
}
export type Landing = { variant: Variant; signup_url: string; signup_source: string | null; cover_image_url: string; image_url: string; additional_images: string[]; youtube_url: string; notice: string; published: boolean; revision: string };
