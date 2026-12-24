import { parseYoutubeUrl } from "@/lib/tools/youtube-download";

export function mp4Url(value: string) {
  if (!/^https:\/\/\S+$/iu.test(value) || !URL.canParse(value)) return "";
  const url = new URL(value);
  return !url.username && !url.password && /\.mp4$/iu.test(url.pathname) ? url.href : "";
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
