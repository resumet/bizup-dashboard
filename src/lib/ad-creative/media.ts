import type { CreativeRow } from "./model";

export type CreativeMedia = { name: string; url: string; image: string };
export const creativeMediaKey = (row: Pick<CreativeRow, "platform" | "webinar" | "ad">) =>
  JSON.stringify([row.platform, row.webinar.normalize("NFKC").trim(), row.ad.normalize("NFKC").trim()]);

export function creativeMediaFromWorkbook(book: { sheet: string; data: unknown[][] }[]) {
  const media: Record<string, CreativeMedia> = {};
  const text = (value: unknown) => String(value ?? "").trim();
  const safeUrl = (value: unknown) => /^https:\/\/[^\s]+$/i.test(text(value)) ? text(value) : "";
  const records = (name: string) => {
    const rows = book.find(tab => tab.sheet === name)?.data ?? [];
    return rows.slice(1).map(row => Object.fromEntries((rows[0] ?? []).map((header, i) => [text(header), row[i]])));
  };
  const rules = records("campaignList_raw");
  for (const platform of ["google", "meta"] as const) {
    for (const row of records(platform === "google" ? "gads_creatives_raw" : "meta_creatives_raw")) {
      const campaign = text(row.campaign_name).toLowerCase();
      const webinar = text(rules.find(rule => text(rule.condition) && campaign.includes(text(rule.condition).toLowerCase()))?.webinarName);
      if (!webinar || !row.ad_name) continue;
      const name = text(row.ad_name);
      const image = safeUrl(row.image_url);
      const url = safeUrl(text(row.youtube_urls).split(/\s*\|\s*/)[0]) || safeUrl(row.instagram_permalink) || safeUrl(row.preview_link) || image;
      if (url || image) media[creativeMediaKey({ platform, webinar, ad: name })] = { name, url, image };
    }
  }
  for (const row of book.find(tab => tab.sheet === "creative_links")?.data.slice(1) ?? []) {
    for (const [platform, column] of [["meta", 1], ["google", 3]] as const) {
      const url = safeUrl(row[5]);
      if (!row[column] || !url) continue;
      const name = text(row[column]);
      const key = creativeMediaKey({ platform, webinar: text(row[0]), ad: name });
      media[key] = { name, url, image: media[key]?.image ?? "" };
    }
  }
  return media;
}
