import type { YoutubeChannelSuggestion } from "@/lib/course-operations/types";
import { pairedAppearanceLabel } from "./appearance-fees";
import { emptyAppearance, type Appearance } from "./model";

export const batchChannelNames = [
  "이웃집 사장", "우동사(우리동네사장)", "배워야산다", "인생수업", "실전부업클럽", "꿈꾸는사람들",
  "머니로드", "머니멘터리", "초월스토리", "돈터뷰", "옆집CEO", "돈캐는사람들",
] as const;
export const maxBatchChannels = batchChannelNames.length;

function nameKey(value: string) {
  return value.replace(/\s/gu, "").toLowerCase();
}

export function resolveBatchChannel(label: string, suggestions: YoutubeChannelSuggestion[]) {
  if (label === pairedAppearanceLabel) label = "초월스토리";
  const names: string[] = [label];
  if (label === "우동사(우리동네사장)") names.push("우리동네사장", "우동사");
  const keys = names.map(nameKey);
  function matches(name: string) { return keys.includes(nameKey(name)); }
  const channel = suggestions.find(item => matches(item.channelName))
    ?? suggestions.find(item => matches(item.alias ?? ""))
    ?? (batchChannelNames.some(name => name === label) ? suggestions.find(item => matches(item.channelName.split(/[-–—|:]/u)[0])) : undefined);
  if (channel) names.push(channel.channelName, channel.alias || channel.channelName);
  return { label, name: channel?.channelName ?? label, url: channel?.channelUrl ?? "", names: [...new Set(names.map(nameKey))] };
}

export function matchesBatchChannel(row: Appearance, channel: ReturnType<typeof resolveBatchChannel>) {
  return channel.names.includes(nameKey(row.channel_name)) || Boolean(channel.url && channel.url === row.channel_url);
}

export function mergeBatchAppearances(rows: Appearance[], baseline: Record<string, Appearance>, saved: Appearance[],
  channels: ReturnType<typeof resolveBatchChannel>[]) {
  const next = [...rows];
  saved.forEach((item, i) => {
    let index = next.findIndex(row => row.id === item.id);
    if (index < 0) index = next.findIndex(row => !row.id && matchesBatchChannel(row, channels[i]));
    if (index < 0) { next.push(item); return; }
    const draft = next[index];
    const before = baseline[draft.id] ?? emptyAppearance();
    const merged = { ...item };
    // Preserve pending local edits while adopting the saved identity, revision and request status.
    for (const field of ["video_url", "note", "respondent", "landing_utm", "channel_url"] as const) {
      if (draft[field] !== before[field]) merged[field] = draft[field];
    }
    if (draft.is_internal !== before.is_internal) merged.is_internal = draft.is_internal;
    if (draft.channel_name !== before.channel_name && !channels[i].names.includes(nameKey(draft.channel_name))) merged.channel_name = draft.channel_name;
    next[index] = merged;
  });
  return next;
}
