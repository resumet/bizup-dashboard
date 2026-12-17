import { redirect } from "next/navigation";
import { YoutubeChannels } from "@/components/youtube-analyzer/youtube-channels";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { setting } from "@/lib/youtube-analyzer/api";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Analysis } from "@/lib/youtube-analyzer/model";

export default async function YoutubeChannelsPage({ searchParams }: {
  searchParams: Promise<{ channel?: string | string[] }>;
}) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  const { channel } = await searchParams;
  let initialDetail: Analysis | null = null;
  if (typeof channel === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(channel)) {
    const { data, error } = await createAdminClient().from("youtube_analyzed_channels")
      .select("position,channel_id,channel,alias,email,appearance_request_email_sent,category,appearance_fee,rs_percent,memo,excluded_from_updates,metrics,warnings,first_analyzed_at,last_analyzed_at")
      .eq("workspace_id", membership.workspace_id).eq("channel_id", channel)
      .eq("excluded_from_updates", false).maybeSingle();
    if (error) throw new Error("채널 상세 정보를 불러오지 못했습니다.");
    initialDetail = data;
  }
  return <YoutubeChannels key={initialDetail?.channel_id ?? "list"} initialDetail={initialDetail}
    maxUrls={setting("MAX_URLS_PER_BATCH",50,200)} />;
}
