import { pairedChannelIdByName } from "@/lib/youtube-management/appearance-fees";
import type { YoutubeChannelSuggestion } from "./types";

type YoutubeAnalyzedChannelRow = {
  channel: unknown;
  alias?: unknown;
  appearance_fee?: number | null;
  rs_percent?: number | null;
  channel_id?: string;
};

export function decodeReadableUrl(value: string) {
  const normalized = value.trim();
  if (!normalized) return "";

  try {
    return decodeURI(normalized);
  } catch {
    return normalized;
  }
}

export function buildYoutubeChannelSuggestions(
  rows: YoutubeAnalyzedChannelRow[],
): YoutubeChannelSuggestion[] {
  const seen = new Set<string>();

  return rows.flatMap((row) => {
    if (
      !row.channel ||
      typeof row.channel !== "object" ||
      Array.isArray(row.channel)
    ) {
      return [];
    }

    const channel = row.channel as Record<string, unknown>;
    const channelName =
      typeof channel.name === "string" ? channel.name.trim() : "";
    const channelUrl =
      typeof channel.url === "string" ? decodeReadableUrl(channel.url) : "";
    const alias = typeof row.alias === "string" ? row.alias.trim() || null : null;
    if (!channelName || !channelUrl) return [];

    const key = `${channelName.toLocaleLowerCase("ko-KR")}\u0000${channelUrl.toLocaleLowerCase("ko-KR")}`;
    if (seen.has(key)) return [];
    seen.add(key);

    return [{ channelName, channelUrl, alias, ...(row.channel_id ? { channelId: row.channel_id } : {}), rsPercent: row.rs_percent ?? null, appearanceFee: row.appearance_fee ?? null }];
  });
}

function normalizeChannelName(value: string) {
  return value.trim().toLocaleLowerCase("ko-KR");
}

function youtubeChannelHref(value: string | null) {
  const url = value && URL.parse(value);
  if (!url || !["https:", "http:"].includes(url.protocol) ||
      !/^(?:[a-z0-9-]+\.)*youtube\.com$/.test(url.hostname) || url.pathname === "/") return null;
  return url.href;
}

function channelUrlKey(value: string | null) {
  const href = youtubeChannelHref(value);
  if (!href) return null;
  return decodeReadableUrl(new URL(href).pathname).replace(/\/+$/u, "");
}

export function resolveYoutubeAppearanceChannel(
  suggestions: YoutubeChannelSuggestion[],
  channelName: string,
  savedUrl: string | null,
) {
  const href = youtubeChannelHref(savedUrl);
  const key = channelUrlKey(href);
  const byUrl = key && suggestions.find(item =>
    (item.channelId && key === `/channel/${item.channelId}`) || channelUrlKey(item.channelUrl) === key);
  const name = normalizeChannelName(channelName);
  let match = byUrl || undefined;
  if (!match && name) {
    const byName = suggestions.filter(item => normalizeChannelName(item.channelName) === name);
    const matches = byName.length ? byName : suggestions.filter(item => item.alias && normalizeChannelName(item.alias) === name);
    if (matches.length === 1) match = matches[0];
    if (!matches.length) {
      const pairedId = pairedChannelIdByName(name);
      if (pairedId) match = suggestions.find(item => item.channelId === pairedId);
    }
  }
  return {
    name: match?.alias || match?.channelName || channelName,
    href: href ?? youtubeChannelHref(match?.channelUrl ?? null),
    channelKey: match?.channelId ?? channelUrlKey(match?.channelUrl ?? null) ?? key ?? name,
    rsPercent: match?.rsPercent ?? null,
    appearanceFee: match?.appearanceFee ?? null,
  };
}

export function findYoutubeChannelUrlByName(
  suggestions: YoutubeChannelSuggestion[],
  channelName: string,
) {
  const normalizedChannelName = normalizeChannelName(channelName);
  if (!normalizedChannelName) return "";

  return (
    suggestions.find(
      (suggestion) =>
        normalizeChannelName(suggestion.channelName) === normalizedChannelName
        || normalizeChannelName(suggestion.alias ?? "") === normalizedChannelName,
    )?.channelUrl ?? ""
  );
}

export function displayYoutubeChannelName(
  suggestions: YoutubeChannelSuggestion[],
  channelName: string,
) {
  const normalizedChannelName = normalizeChannelName(channelName);
  const matched = suggestions.find((suggestion) =>
    normalizeChannelName(suggestion.channelName) === normalizedChannelName
    || normalizeChannelName(suggestion.alias ?? "") === normalizedChannelName,
  );
  return matched?.alias || channelName;
}
