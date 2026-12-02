import { matchAppliedChannels, recentMaxima, type ChannelRecord, type SharedChannel } from "@/lib/youtube-management/channel-share";
import { mediaError, mediaMember, privateHeaders } from "@/lib/youtube-management/server";
import type { Video } from "@/lib/youtube-analyzer/model";

export async function GET(_: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { admin, course } = await mediaMember((await params).courseId);
    const applications: { channel_name: string; channel_url: string }[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await admin.from("course_youtube_appearances")
        .select("channel_name,channel_url").eq("course_id", course.id).in("request_status", ["requested", "confirmed", "declined"])
        .order("sort_order").order("created_at").order("id").range(offset, offset + 499);
      if (error) throw error;
      applications.push(...data);
      if (data.length < 500) break;
    }
    if (!applications.length) return Response.json({ channels: [] }, { headers: privateHeaders });
    const catalog: ChannelRecord[] = [];
    for (let offset = 0; ; offset += 500) {
      const result = await admin.from("youtube_analyzed_channels").select("channel_id,channel,alias").eq("workspace_id", course.workspace_id)
        .order("channel_id").range(offset, offset + 499);
      if (result.error) throw result.error;
      catalog.push(...result.data);
      if (result.data.length < 500) break;
    }
    const matches = matchAppliedChannels(applications, catalog);
    const ids = matches.flatMap(m => m.record ? [m.record.channel_id] : []);
    const videos = new Map<string, Video[]>();
    for (let i = 0; i < ids.length; i += 100) {
      const recent = await admin.rpc("youtube_channel_recent_videos", { p_workspace_id: course.workspace_id, p_channel_ids: ids.slice(i, i + 100), p_limit: 5 });
      if (recent.error) throw recent.error;
      for (const row of recent.data as { channel_id: string; data: Video }[]) {
        const group = videos.get(row.channel_id) ?? [];
        group.push(row.data);
        videos.set(row.channel_id, group);
      }
    }
    const channels: SharedChannel[] = matches.map(({ record, name, url }) => ({
      name, url, matched: !!record, subscribers: record?.channel.subscribers ?? null, videos: record?.channel.reported ?? null,
      ...recentMaxima(record ? videos.get(record.channel_id) ?? [] : []),
    }));
    return Response.json({ channels }, { headers: privateHeaders });
  } catch (error) { return mediaError(error); }
}
