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
export function isLandingImageUrl(url: string, folderUrl: string) {
  return url.startsWith(folderUrl) && /^[0-9a-f-]{36}\.(?:webp|gif|jpeg|png)$/.test(url.slice(folderUrl.length));
}
export type Landing = { landing_title: string; variant: Variant; gtm_container_id: string; signup_url: string; signup_source: string | null; cover_image_url: string; image_url: string; additional_images: string[]; youtube_url: string; notice: string; published: boolean; revision: string };

export function formatLandingSchedule(webinarAt?: string | null) {
  const date = webinarAt ? new Date(webinarAt) : null;
  if (!date || !Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric",
    weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const {year, month, day, weekday, hour, minute} = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${year}년 ${month}월 ${day}일 (${weekday}) ${hour}:${minute}`;
}
