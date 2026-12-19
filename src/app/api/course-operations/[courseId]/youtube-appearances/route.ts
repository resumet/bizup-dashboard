import { createAdminClient } from "@/lib/supabase/admin";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    const admin = createAdminClient();
    const { data: course, error: courseError } = await admin.from("courses").select("id,workspace_id")
      .eq("id", courseId).eq("workspace_id", membership.workspace_id).maybeSingle();
    if (courseError) throw courseError;
    if (!course) return Response.json({ message: "강의를 찾을 수 없습니다." }, { status: 404 });
    const { data, error } = await admin.from("course_youtube_appearances")
      .select("id,revision,channel_name,channel_url,request_status,note,filming_completed").eq("course_id", courseId)
      .in("request_status", ["confirmed", "requested", "declined"]).order("sort_order").order("created_at");
    if (error) throw error;
    const { data: channels, error: channelsError } = await admin.from("youtube_analyzed_channels")
      .select("channel,alias,appearance_fee,rs_percent").eq("workspace_id", course.workspace_id);
    if (channelsError) throw channelsError;
    const normalize = (value: unknown) => typeof value === "string"
      ? value.normalize("NFKC").replace(/[\s_-]/gu, "").toLocaleLowerCase("ko-KR")
      : "";
    const appearances = data.map(row => {
      const channel = channels.find(item => {
        const channelName = item.channel && typeof item.channel === "object" && !Array.isArray(item.channel)
          ? (item.channel as Record<string, unknown>).name : "";
        return normalize(channelName) === normalize(row.channel_name)
          || normalize(item.alias) === normalize(row.channel_name);
      });
      return { ...row, appearance_fee: channel?.appearance_fee ?? null, rs_percent: channel?.rs_percent ?? null };
    });
    return Response.json({ appearances }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
