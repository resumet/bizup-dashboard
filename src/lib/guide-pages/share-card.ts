import type { Metadata } from "next";

export type GuideShareCard = { title: string; description: string; imagePath: string | null };
export const emptyGuideShareCard: GuideShareCard = { title: "", description: "", imagePath: null };

export function guideShareMetadata(page: { title: string; shareCard: GuideShareCard; version: number }, token: string): Metadata {
  const title = page.shareCard.title || page.title;
  const description = page.shareCard.description;
  const origin = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "bizup-dashboard.vercel.app"}`;
  const url = new URL(`/public/guide-pages/${token}`, origin).href;
  const images = page.shareCard.imagePath ? [{ url: `${url}/share-image?v=${page.version}`, alt: title }] : [];
  return {
    title: { absolute: title }, description,
    openGraph: { title, description, url, type: "website", locale: "ko_KR", images },
    twitter: { card: images.length ? "summary_large_image" : "summary", title, description, images },
    robots: { index: false, follow: false }, referrer: "no-referrer",
  };
}
