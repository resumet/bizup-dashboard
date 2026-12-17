import { applyPairedAppearanceFees, appearanceFeeWithVat } from "./appearance-fees";
import type { YoutubeChannelSuggestion } from "@/lib/course-operations/types";
import { resolveYoutubeAppearanceChannel } from "@/lib/course-operations/youtube-channels";

export const YOUTUBE_COURSE_GROUPS = [
  { key: "ongoing", label: "진행중", defaultOpen: true },
  { key: "preparing", label: "준비중", defaultOpen: true },
  { key: "completed", label: "완료", defaultOpen: false },
  { key: "canceled", label: "취소", defaultOpen: false },
  { key: "on_hold", label: "보류", defaultOpen: false },
] as const;

type YoutubeCourseGroupKey = (typeof YOUTUBE_COURSE_GROUPS)[number]["key"];

export type AppearanceChannel = { id?: string; revision?: number; requested?: boolean; videoUrl?: string; rsPercent?: number | null; channelKey: string; note?: string; name: string; href: string | null; appearanceFee: number | null; confirmed: boolean; declined: boolean };

type AppearanceRow = { id?: string; revision?: number; note?: string | null; video_url?: string | null; channel_name: string; channel_url: string | null; request_status: string };

export function courseAppearanceChannels(suggestions: YoutubeChannelSuggestion[], rows: AppearanceRow[]): AppearanceChannel[] {
  const channels = rows.map(row => ({
    ...resolveYoutubeAppearanceChannel(suggestions, row.channel_name, row.channel_url),
    id: row.id, revision: row.revision,
    note: row.note ?? "",
    videoUrl: row.video_url ?? "",
    requested: row.request_status === "requested",
    confirmed: row.request_status === "confirmed",
    declined: row.request_status === "declined",
  }));
  return applyPairedAppearanceFees(channels, channel => ({ id: channel.channelKey, name: channel.name }));
}

export function orderedChannelChips(channels: readonly AppearanceChannel[]) {
  const seen = new Set<string>();
  const chips = [];
  for (const channel of [...channels].sort((a, b) => Number(a.declined) - Number(b.declined))) {
    const name = channel.name.trim();
    const key = channel.channelKey;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    chips.push({ name, href: channel.href, declined: channel.declined, appearanceFee: channel.appearanceFee });
  }
  return chips;
}

export function confirmedFeeSummary(channels: AppearanceChannel[]) {
  const confirmed = orderedChannelChips(channels.filter(channel => channel.confirmed));
  let total = 0;
  let missing = 0;
  for (const channel of confirmed) {
    if (channel.appearanceFee === null) missing++;
    else total += appearanceFeeWithVat(channel.appearanceFee);
  }
  return { total: missing > 0 && missing === confirmed.length ? null : total, missing };
}

export function formatAppearanceFee(fee: number | null) {
  return fee === null ? "미등록" : `${fee.toLocaleString("ko-KR")}원`;
}

export function countYoutubeAppearances(appearances: readonly { request_status: string; upload_date?: string | null }[]) {
  return {
    appearanceCount: appearances.length,
    confirmedAppearanceCount: appearances.filter((appearance) => appearance.request_status === "confirmed").length,
    uploadCompletedCount: appearances.filter((appearance) => Boolean(appearance.upload_date)).length,
  };
}

export function groupYoutubeCourses<T extends { status?: string | null }>(courses: readonly T[]) {
  const grouped: Record<YoutubeCourseGroupKey, T[]> = {
    ongoing: [],
    preparing: [],
    completed: [],
    canceled: [],
    on_hold: [],
  };
  for (const course of courses) {
    if (course.status === "preparing" || course.status === "completed" || course.status === "canceled" || course.status === "on_hold") {
      grouped[course.status].push(course);
    } else {
      grouped.ongoing.push(course);
    }
  }
  return grouped;
}
