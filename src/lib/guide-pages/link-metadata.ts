import "server-only";
import { Parser } from "htmlparser2";
import { previewUrl } from "./link-preview";
import { getPublicResponse } from "./public-response";

export function parsePreviewMetadata(html: string, pageUrl: URL, ogImageOnly = false) {
  const meta = new Map<string, string>();
  let title = "";
  let inTitle = false;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === "title") inTitle = true;
      if (name !== "meta" || !attrs.content) return;
      const key = (attrs.property || attrs.name || "").toLowerCase();
      if (!meta.has(key)) meta.set(key, attrs.content);
    },
    ontext(text) { if (inTitle) title += text; },
    onclosetag(name) {
      if (name === "title") inTitle = false;
    },
  });
  parser.end(html);
  const clean = (value: string, limit: number) => value.replace(/\s+/gu, " ").trim().slice(0, limit);
  let imageUrl = "";
  const imageKeys = ogImageOnly ? ["og:image"] : ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"];
  for (const key of imageKeys) {
    const value = meta.get(key)?.trim();
    if (!value || !URL.canParse(value, pageUrl)) continue;
    const image = previewUrl(new URL(value, pageUrl).href);
    if (image) { imageUrl = image.href; break; }
  }
  return {
    title: clean(meta.get("og:title") || meta.get("twitter:title") || title, 300),
    description: clean(meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || "", 500),
    imageUrl,
  };
}

export async function fetchPreviewMetadata(input: URL, signal = AbortSignal.timeout(4000), ogImageOnly = false) {
  const response = await getPublicResponse(input, "text/html", signal);
  if (!response) return null;
  const { res, url } = response;
  try {
    if (res.statusCode !== 200 || !/^text\/html\b/iu.test(res.headers["content-type"] ?? "")) return null;
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of res) {
      const part = (chunk as Buffer).subarray(0, 131072 - length);
      chunks.push(part);
      length += part.length;
      // Streamed pages can place their Open Graph tags after the document head.
      if (length >= 131072) break;
    }
    return parsePreviewMetadata(Buffer.concat(chunks).toString("utf8"), url, ogImageOnly);
  } finally {
    res.destroy();
  }
}
