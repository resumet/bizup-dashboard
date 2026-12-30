import { parseYoutubeUrl } from "@/lib/tools/youtube-download";

export function mp4Url(value: string) {
  if (!/^https:\/\/\S+$/iu.test(value) || !URL.canParse(value)) return "";
  const url = new URL(value);
  return !url.username && !url.password && /\.mp4$/iu.test(url.pathname) ? url.href : "";
}

export function youtubeStartSeconds(href: string) {
  const url = new URL(href);
  const value = url.searchParams.get("t") ?? url.searchParams.get("start")
    ?? new URLSearchParams(url.hash.slice(1)).get("t") ?? "";
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i.exec(value);
  if (!match) return 0;
  const seconds = Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
  return Number.isSafeInteger(seconds) ? seconds : 0;
}

export function emailVideo(line: string) {
  const [href, extra, trailing] = line.trim().split(/\s+/u);
  if (trailing || !/^https:\/\//iu.test(href)) return null;
  const mp4 = mp4Url(extra || href);
  if (extra && !mp4) return null;
  if (!extra && mp4) return { href: mp4, mp4, videoId: "", thumbnail: "" };
  try {
    const { videoId } = parseYoutubeUrl(href);
    return { href, mp4, videoId, thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` };
  } catch {
    return null;
  }
}
