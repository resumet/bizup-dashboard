import { appearanceChannelLabel } from "./appearance-fees";
import { parseSource, type Channel, type Video } from "@/lib/youtube-analyzer/model";
import { decodeReadableUrl } from "@/lib/course-operations/youtube-channels";

type AppliedChannel = { channel_name: string; channel_url: string };
export type ChannelRecord = { channel_id: string; channel: Pick<Channel, "name" | "url" | "subscribers" | "reported">; alias: string | null };
export type SharedChannel = { name: string; url: string; subscribers: number | null; videos: number | null; maxViews: number | null; maxComments: number | null; matched: boolean };

function channelKey(value: string) {
  try {
    const source = parseSource(value);
    if (source.kind === "channel") return source.value;
    if (source.kind !== "video") return source.normalized.toLowerCase();
  } catch { /* Legacy channel URLs can use a custom /c/ address. */ }
  const url = URL.parse(value);
  return url ? url.hostname.replace(/^www\./, "") + decodeReadableUrl(url.pathname).replace(/\/$/, "") : "";
}

export function matchAppliedChannels(applications: AppliedChannel[], catalog: ChannelRecord[]) {
  const seen = new Set<string>();
  return applications.flatMap(row => {
    const urlKey = channelKey(row.channel_url);
    const normalized = row.channel_name.trim().toLocaleLowerCase("ko-KR");
    const byUrl = urlKey ? catalog.find(c => c.channel_id === urlKey || channelKey(c.channel.url) === urlKey) : undefined;
    const byName = catalog.filter(c => c.channel.name.trim().toLocaleLowerCase("ko-KR") === normalized);
    const matches = byName.length ? byName : catalog.filter(c => c.alias?.trim().toLocaleLowerCase("ko-KR") === normalized);
    const record = byUrl ?? (matches.length === 1 && !/^UC[\w-]{22}$/.test(urlKey) ? matches[0] : undefined);
    const key = record?.channel_id ?? (urlKey || normalized);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ record, name: appearanceChannelLabel(record?.channel.name || row.channel_name, record?.channel_id), url: decodeReadableUrl(record?.channel.url || row.channel_url) }];
  });
}

export function recentMaxima(videos: Pick<Video, "views" | "comments">[]) {
  // The database selects the five latest videos by publish date before aggregating.
  function maximum(metric: "views" | "comments") {
    const values = videos.map(v => v[metric]).filter((n): n is number => typeof n === "number" && Number.isFinite(n));
    return values.length ? Math.max(...values) : null;
  }
  return { maxViews: maximum("views"), maxComments: maximum("comments") };
}

export function shareFields(channel: SharedChannel) {
  const number = (value: number | null, unit: string) => value === null ? "미집계" : `${value.toLocaleString("ko-KR")}${unit}`;
  return [
    ["채널명", channel.name],
    ["채널 주소", channel.url || "미등록"],
    ["구독자 수", channel.matched && channel.subscribers === null ? "비공개 또는 미제공" : number(channel.subscribers, "명")],
    ["최근 5개 영상 최대 조회수", number(channel.maxViews, "회")],
    ["최근 5개 영상 최대 댓글 수", number(channel.maxComments, "개")],
    ["전체 영상 수", number(channel.videos, "개")],
  ] as const;
}
