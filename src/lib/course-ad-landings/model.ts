export const variants = ["google", "domestic"] as const;
export type Variant = typeof variants[number];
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
  if (query.has("channel") || query.has("media")) {
    const campaign = (query.get("channel") || "").slice(0, 160);
    const placement = (query.get("media") || "").slice(0, 160);
    const source = campaign === paidChannel ? paidSources[variant].find(key => paidMedia[key] === placement) : undefined;
    return { source: source ?? "unknown", medium: campaign === paidChannel ? "paid" : "", campaign, placement, trackingFormat: "channel-media" } as const;
  }
  const source = query.get("utm_source");
  let media: "google" | "naver" | "kakao" | "unknown" = "unknown";
  if (variant === "google" && source === "google") media = source;
  if (variant === "domestic" && (source === "naver" || source === "kakao")) media = source;
  return {
    source: media,
    medium: (query.get("utm_medium") || "").slice(0, 160),
    campaign: (query.get("utm_campaign") || "").slice(0, 160),
    placement: (query.get("utm_content") || "").slice(0, 160),
  };
}
export function landingPath(courseId: string, variant: Variant) {
  return `/public/ad-landings/${courseId}/${variant}`;
}
export function isLandingImageUrl(url: string, folderUrl: string) {
  return url.startsWith(folderUrl) && /^[0-9a-f-]{36}\.(?:webp|gif)$/.test(url.slice(folderUrl.length));
}
export type Landing = { variant: Variant; image_url: string; additional_images: string[]; notice: string; published: boolean; revision: string };
