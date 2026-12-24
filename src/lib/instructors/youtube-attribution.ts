import { organicYoutubeName } from "@/lib/course-landing-utms/media";
import type { CourseCostCalculationDetails, YoutubeAppearanceFeeCostDetails, YoutubeRsCostDetails } from "@/lib/course-costs/types";
import { normalizeYoutubeRsMatchValue as normalize } from "@/lib/course-costs/youtube-rs";
import { appearanceFeeWithVat } from "@/lib/youtube-management/appearance-fees";

export type Expense = { name: string; categoryCode: string; managerName: string; grossAmount: number; calculationDetails?: CourseCostCalculationDetails | null };
export type YoutubeChannelCosts = { appearanceFee: number | null; rsFee: number | null };
const unknownAttributionTags = new Set(["", "유입정보없음", "미기재", "미확인", "없음", "unknown", "경로불명", "채널미확인"]);
const youtube = new Set(["유튜브", "youtube"]);
const genericSources = new Set(["오가닉", "제휴", "콘텐츠", "organic", "페이드", "광고"]);
const otherMedia = new Set([
  "구글", "google", "메타", "meta", "인스타", "인스타그램", "instagram", "현장속으로메타", "현장속으로구글",
  "강사인스타그램", "문자메시지", "블로그", "네이버카페", "카카오모먼트", "쓰레드", "threads", "당근", "무료강의안내방",
]);
const unknownChannel = "채널 미확인";

/** A shared nickname identifies YouTube traffic but cannot identify an individual channel. */
export function youtubeCatalogAliases(channels: readonly { channelName: string; alias?: string | null }[], ambiguous: "unidentified" | "omit" = "unidentified") {
  const options = new Map<string, Set<string>>();
  const canonicalNames = new Map<string, string>();
  for (const { channelName, alias } of channels) {
    const identity = normalize(channelName);
    const display = ambiguous === "omit" ? channelName : canonicalNames.get(identity) ?? channelName;
    canonicalNames.set(identity, display);
    for (const value of [channelName, alias]) {
      if (!value) continue;
      const key = normalize(value);
      if (!key) continue;
      const names = options.get(key) ?? new Set<string>();
      names.add(display);
      options.set(key, names);
    }
  }
  const aliases = new Map<string, string>();
  for (const [key, names] of options) {
    if (names.size === 1) aliases.set(key, [...names][0]);
    else if (ambiguous === "unidentified") aliases.set(key, unknownChannel);
  }
  return aliases;
}

export function appearanceFeeCharges(detail: YoutubeAppearanceFeeCostDetails) {
  return detail.channels.flatMap(ch => ch.included && ch.appearanceFee !== null
    ? [{ channel: ch.channelName, amount: appearanceFeeWithVat(ch.appearanceFee) }] : []);
}

export function rsFeeCharges(detail: YoutubeRsCostDetails) {
  return detail.channels.map(ch => {
    const payers = ch.payers.filter(p => p.included);
    return { channel: ch.channelName, percent: ch.rsPercent, payers, amount: payers.reduce((sum, p) => sum + p.feeAmount, 0) };
  });
}

export function legacyYoutubeExpenseChannel(name: string) {
  return /[（(]([^()（）]+)[)）]\s*$/u.exec(name)?.[1] ?? name.split(" · ")[1];
}

export function youtubeExpenseField(category: string, name: string, detailKind?: string | null): keyof YoutubeChannelCosts | null {
  if (detailKind === "YOUTUBE_APPEARANCE_FEE") return "appearanceFee";
  if (detailKind === "YOUTUBE_RS") return "rsFee";
  if (category === "YOUTUBE_FIXED") return "appearanceFee";
  if (category === "YOUTUBE_RS") return "rsFee";
  if (!detailKind && ["", "CUSTOM", "LEGACY", "MIGRATED"].includes(category)) {
    if (/유튜브.*RS/iu.test(name)) return "rsFee";
    if (/유튜브.*출연료/u.test(name)) return "appearanceFee";
  }
  return null;
}

export function youtubeSourceName(name: string) {
  return normalize(name) === "현장속으로자체mcn" ? "현장속으로" : name.trim();
}

type Tag = { source: string; medium: string };
export function courseYoutubeAttribution(
  appearances: readonly string[], tags: readonly Tag[], expenses: readonly Expense[], aliases: ReadonlyMap<string, string>,
) {
  const known = new Map<string, string>();
  const costs = new Map<string, YoutubeChannelCosts>();
  let unmatchedFees = 0;

  // Preserve a channel association saved with an appearance fee even if the old nickname is no longer in the catalog.
  const savedAliases = youtubeCatalogAliases(expenses.flatMap(({ calculationDetails: detail }) =>
    detail?.kind === "YOUTUBE_APPEARANCE_FEE" ? detail.channels.filter(ch => ch.linkedChannelName)
      .map(ch => ({ channelName: aliases.get(normalize(ch.linkedChannelName)) ?? ch.linkedChannelName, alias: ch.channelName })) : []));
  function catalogName(key: string) {
    return aliases.get(key) ?? savedAliases.get(key);
  }
  function knownChannel(value: string) {
    const key = normalize(value);
    const name = known.get(key) ?? catalogName(key);
    return name === unknownChannel ? undefined : name;
  }
  function canonicalChannel(value: string) {
    const key = normalize(value);
    if (unknownAttributionTags.has(key) || genericSources.has(key) || youtube.has(key)) return unknownChannel;
    const name = youtubeSourceName(value);
    const canonical = known.get(normalize(name)) ?? catalogName(normalize(name)) ?? name;
    if (canonical === unknownChannel) return unknownChannel;
    known.set(key, canonical);
    known.set(normalize(canonical), canonical);
    return canonical;
  }
  function resolveChannel(source: string, medium: string) {
    const organic = organicYoutubeName(source, medium);
    if (organic) return canonicalChannel(organic);
    const s = normalize(source), m = normalize(medium);
    if (otherMedia.has(s) || otherMedia.has(m)) return null;
    if (youtube.has(m)) return canonicalChannel(source);
    if (youtube.has(s)) return canonicalChannel(medium);
    if (unknownAttributionTags.has(m)) return knownChannel(source) ?? null;
    return knownChannel(medium) ?? null;
  }
  function channelCosts(value: string) {
    const name = canonicalChannel(value);
    const entry = costs.get(name) ?? { appearanceFee: null, rsFee: null };
    costs.set(name, entry);
    return entry;
  }
  function addCost(channel: string | undefined, field: keyof YoutubeChannelCosts, amount: number) {
    if (!channel || canonicalChannel(channel) === unknownChannel) {
      unmatchedFees += amount;
      return;
    }
    const entry = channelCosts(channel);
    entry[field] = (entry[field] ?? 0) + amount;
  }
  for (const name of appearances) {
    if (name.trim()) channelCosts(name);
  }
  for (const tag of tags) {
    if (youtube.has(normalize(tag.medium)) || youtube.has(normalize(tag.source)) || organicYoutubeName(tag.source, tag.medium)) resolveChannel(tag.source, tag.medium);
  }
  // Learn structured channel names before matching historical expenses by manager name.
  for (const { calculationDetails: detail } of expenses) {
    if (detail?.kind === "YOUTUBE_APPEARANCE_FEE" || detail?.kind === "YOUTUBE_RS") {
      for (const channel of detail.channels) canonicalChannel(channel.channelName);
    }
  }
  for (const cost of expenses) {
    const detail = cost.calculationDetails;
    if (detail?.kind === "YOUTUBE_APPEARANCE_FEE") {
      for (const { channel, amount } of appearanceFeeCharges(detail)) addCost(channel, "appearanceFee", amount);
    } else if (detail?.kind === "YOUTUBE_RS") {
      for (const { channel, percent, amount } of rsFeeCharges(detail)) {
        if (percent !== null || amount > 0) addCost(channel, "rsFee", amount);
      }
    } else {
      const field = youtubeExpenseField(cost.categoryCode, cost.name, detail?.kind);
      if (!field) continue;
      const name = legacyYoutubeExpenseChannel(cost.name);
      const channel = name || knownChannel(cost.managerName);
      addCost(channel, field, cost.grossAmount);
    }
  }
  return { costs, unmatchedFees, resolveChannel };
}
