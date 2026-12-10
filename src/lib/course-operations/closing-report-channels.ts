import "server-only";
import { loadLandingUtms } from "@/lib/course-landing-utms/server";
import type { Applicant } from "@/lib/free-students/model";
import { allPages, courseSettlementCosts, courseYoutubeAppearances } from "@/lib/instructors/performance-data";
import { courseYoutubeAttribution, youtubeCatalogAliases } from "@/lib/instructors/youtube-attribution";
import { normalizeYoutubeRsMatchValue as normalize } from "@/lib/course-costs/youtube-rs";
import type { createAdminClient } from "@/lib/supabase/admin";
import { loadChannelSuggestions } from "@/lib/youtube-management/server";
import { toKoreaDate } from "./schedule";

type InternalAppearance = {
  channel: { name: string }; filming_date: string | null; upload_date: string | null; published_url: string;
};
type Admin = ReturnType<typeof createAdminClient>;

export async function loadClosingYoutubeContext(
  admin: Admin, workspaceId: string, courseId: string, applicants: readonly Pick<Applicant, "inflowPath" | "mediaChannel">[],
  catalogPromise = loadChannelSuggestions(admin, workspaceId),
) {
  const [expenses, appearances, internal, catalog] = await Promise.all([
    courseSettlementCosts(admin, workspaceId, courseId),
    courseYoutubeAppearances(admin, courseId),
    allPages<InternalAppearance>((from, to) => admin.from("internal_youtube_appearances")
      .select("channel:internal_youtube_channels!inner(name),filming_date,upload_date,published_url")
      .eq("workspace_id", workspaceId).eq("course_id", courseId).order("id").range(from, to).returns<InternalAppearance[]>()),
    catalogPromise,
  ]);
  const today = toKoreaDate(new Date().toISOString());
  const channelNames = [
    ...appearances.map(ch => ch.channel_name),
    ...internal.filter(ch => ch.published_url || (ch.upload_date && ch.upload_date <= today) || (ch.filming_date && ch.filming_date <= today))
      .map(ch => ch.channel.name),
  ];
  const aliases = youtubeCatalogAliases(catalog);
  const linked = appearances.filter(ch => ch.landing_utm);
  if (linked.length) {
    const utms = await loadLandingUtms(admin, courseId);
    const links = utms.filter(utm => ["유튜브", "youtube"].includes(normalize(utm.medium)));
    const selected = linked.flatMap(ch => links.filter(utm => utm.url === ch.landing_utm || utm.short_url === ch.landing_utm)
      .map(utm => ({ channelName: aliases.get(normalize(ch.channel_name)) ?? ch.channel_name, alias: utm.referral_code })));
    // A saved, unambiguous link on this course identifies the channel for its referral code.
    for (const [key, name] of youtubeCatalogAliases(selected)) aliases.set(key, name);
  }
  const tags = applicants.map(row => ({ source: String(row.inflowPath ?? ""), medium: String(row.mediaChannel ?? "") }));
  return courseYoutubeAttribution(channelNames, tags, expenses, aliases);
}
