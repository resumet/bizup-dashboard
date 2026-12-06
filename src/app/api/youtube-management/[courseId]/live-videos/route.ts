import { z } from "zod";
import { parseLiveVideos } from "@/lib/course-operations/validation";
import { mediaMember, MediaError, mediaError, privateHeaders } from "@/lib/youtube-management/server";

export async function PUT(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) throw new MediaError("허용되지 않은 요청입니다.", 403);
    const { courseId } = await params;
    const { admin, membership } = await mediaMember(courseId);
    const body = z.object({ expectedIds: z.array(z.uuid()).max(50), rows: z.array(z.unknown()).max(50) }).parse(await request.json());
    let rows;
    try { rows = parseLiveVideos(body.rows); }
    catch (error) { throw new MediaError(error instanceof Error ? error.message : "영상 정보를 확인해 주세요."); }
    const { data, error } = await admin.rpc("save_course_live_video_links", {
      p_course_id: courseId, p_workspace_id: membership.workspace_id, p_expected_ids: body.expectedIds, p_rows: rows,
    });
    if (error?.message === "video_list_changed") throw new MediaError("다른 사용자가 영상 목록을 변경했습니다. 새로고침 후 다시 확인해 주세요.", 409);
    if (error) throw error;
    return Response.json({ rows: data }, { headers: privateHeaders });
  } catch (error) { return mediaError(error); }
}
