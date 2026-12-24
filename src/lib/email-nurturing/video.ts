import { parseYoutubeUrl } from "@/lib/tools/youtube-download";

export function emailVideo(line: string) {
  const href = line.trim();
  if (!/^https:\/\/\S+$/iu.test(href)) return null;
  try {
    const { videoId } = parseYoutubeUrl(href);
    return { href, videoId, thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` };
  } catch {
    return null;
  }
}
