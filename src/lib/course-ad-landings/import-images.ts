import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Parser } from "htmlparser2";
import sharp from "sharp";
import { previewUrl } from "@/lib/guide-pages/link-preview";
import { getPublicResponse } from "@/lib/guide-pages/public-response";
import type { Variant } from "./model";

export function detailImageUrls(html: string, page: URL) {
  return landingArtwork(html,page).urls;
}

export function landingArtwork(html: string, page: URL) {
  let ogTitle = "";
  let pageTitle = "";
  let heading = "";
  let capture: "title" | "h1" | null = null;
  let cover = "";
  let og = "";
  const images: { src: string; priority: number }[] = [];
  const stack: number[] = [];
  const parser = new Parser({
    onopentag(tag, attrs) {
      let scope = stack.at(-1) ?? 0;
      // React streams the course body inside a hidden Suspense segment before hydration.
      const segment = tag === "div" && /^S:[\da-f]+$/i.test(attrs.id ?? "");
      if (["nav","header","footer","aside","noscript","template","script"].includes(tag) || ("hidden" in attrs && !segment)) scope = -1;
      if (scope >= 0 && ["main","article"].includes(tag)) scope = Math.max(scope,1);
      if (scope >= 0 && /(?:detail[-_ ]?(?:images?|content|description)|product[-_ ]?detail|course[-_ ]?detail)/i.test([attrs.id,attrs.class].join(" "))) scope = 2;
      stack.push(scope);
      if (tag === "meta" && (attrs.property || attrs.name)?.toLowerCase() === "og:title" && !ogTitle) {
        ogTitle = attrs.content?.trim() || "";
      }
      if (scope >= 0 && ((tag === "title" && !pageTitle) || (tag === "h1" && !heading))) capture = tag;
      if (capture === "h1" && tag === "br") heading += " ";
      if (tag === "meta" && attrs.property?.toLowerCase() === "og:image" && !og && attrs.content && URL.canParse(attrs.content,page)) {
        og = previewUrl(new URL(attrs.content,page).href)?.href ?? "";
      }
      if (tag !== "img" || scope < 0) return;
      const explicit = /^(?:Detail Image\s*\d+|.*상세 이미지\s*[\d,]+)$/iu.test(attrs.alt?.trim() ?? "");
      if (!explicit && !("data-landing-cover" in attrs) && /logo|avatar|icon|profile|thumbnail|badge|로고|프로필/i.test([attrs.alt,attrs.class,attrs.src].join(" "))) return;
      const value = attrs["data-src"] || attrs["data-original"] || attrs["data-lazy-src"] || attrs.src;
      if (!value || !URL.canParse(value,page)) return;
      const url = new URL(value,page);
      const original = url.pathname === "/_next/image" ? url.searchParams.get("url") : null;
      const src = original && URL.canParse(original,page) ? new URL(original,page) : url;
      if (!previewUrl(src.href) || /\.svg$/i.test(src.pathname)) return;
      if ("data-landing-cover" in attrs) { cover = src.href; return; }
      if (!explicit && !scope) return;
      images.push({src:src.href,priority:explicit ? 3 : scope});
    },
    ontext(text) {
      if (capture === "title") pageTitle += text;
      if (capture === "h1" && (stack.at(-1) ?? 0) >= 0) heading += text;
    },
    onclosetag(tag) {
      if (tag === capture) capture = null;
      stack.pop();
    },
  });
  parser.end(html);
  const best = images.reduce((n,image) => Math.max(n,image.priority),0);
  const coverUrl = cover || og;
  const urls = images.filter(image => image.priority === best && (best >= 2 || image.src !== coverUrl)).map(image => image.src);
  const title = (ogTitle || heading.trim() || pageTitle.trim()).replace(/[\r\n\t]+/g," ");
  return { urls, coverUrl, ...(title && {title}) };
}

async function download(url: URL, image: boolean) {
  const result = await getPublicResponse(url,image ? "image/webp,image/png,image/jpeg,image/gif" : "text/html",AbortSignal.timeout(15000));
  if (!result) throw new Error("접근할 수 없는 주소입니다.");
  const { res } = result;
  try {
    if (res.statusCode !== 200 || (!image && !/^text\/html\b/i.test(res.headers["content-type"] ?? ""))) throw new Error("공개 랜딩페이지에 접근할 수 없습니다.");
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of res) {
      bytes += chunk.length;
      if (bytes > (image ? 10 : 4) * 1024 * 1024) throw new Error(image ? "이미지 한 장당 10MB까지 지원합니다." : "페이지 용량이 너무 큽니다.");
      chunks.push(chunk);
    }
    return { url: result.url, bytes: Buffer.concat(chunks) };
  } finally { res.destroy(); }
}

export async function importLandingImages(input: string, bucket: ReturnType<SupabaseClient["storage"]["from"]>,
  workspaceId: string, courseId: string, variant: Variant) {
  const link = previewUrl(input);
  if (!link) throw new Error("공개 랜딩페이지 주소를 확인해 주세요.");
  const page = await download(link,false).catch(() => { throw new Error("랜딩페이지를 열 수 없습니다. 공개된 주소인지 확인해 주세요."); });
  const {urls,coverUrl,title} = landingArtwork(page.bytes.toString("utf8"), page.url);
  if (!urls.length) throw new Error("상세 이미지를 찾지 못했습니다. 공개 랜딩페이지 주소를 확인해 주세요.");
  if (urls.length > 80) throw new Error("한 번에 상세 이미지 80장까지 가져올 수 있습니다.");
  const detailCount = urls.length;
  if (coverUrl) urls.push(coverUrl);
  const paths: string[] = [];
  const images: string[] = [];
  let total = 0;
  try {
    for (let start=0; start<urls.length; start+=3) {
      const batch = await Promise.allSettled(urls.slice(start,start+3).map(async (src,offset) => {
        const index = start + offset;
        const { bytes } = await download(new URL(src),true);
        total += bytes.length;
        if (total > 150 * 1024 * 1024) throw new Error("전체 이미지 용량이 150MB를 초과합니다.");
        const meta = await sharp(bytes, { limitInputPixels: 60_000_000 }).metadata();
        if (!["jpeg","png","webp","gif"].includes(meta.format)) throw new Error("지원하지 않는 이미지 형식입니다.");
        const path = `${workspaceId}/${courseId}/ad-landings/${variant}/${randomUUID()}.${meta.format}`;
        const { error } = await bucket.upload(path,bytes,{contentType:"image/" + meta.format});
        if (error) throw new Error("이미지 저장 실패");
        paths.push(path);
        images[index] = bucket.getPublicUrl(path).data.publicUrl;
      }));
      const failed = batch.findIndex(entry => entry.status === "rejected");
      if (failed >= 0 && start + failed < detailCount) throw new Error(`${start+failed+1}번째 상세 이미지를 가져오지 못했습니다. JPG·PNG·WebP·GIF 형식과 용량(장당 10MB, 전체 150MB)을 확인해 주세요.`);
    }
    return { title, images: images.slice(0,detailCount), coverUrl: images[detailCount] || "", coverFailed: !!coverUrl && !images[detailCount] };
  } catch (error) {
    if (paths.length) await bucket.remove(paths);
    throw error;
  }
}
