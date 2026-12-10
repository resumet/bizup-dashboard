import { z } from "zod";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import { expirePublicSalesPage } from "@/lib/post-sales/public-cache";
import { ShortLinkError } from "@/lib/short-links/client";
import { courseFreeChat } from "@/lib/short-links/course-free-chat";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<{ courseId: string }> };

async function handle(request: Request, { params }: Context) {
  try {
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin && origin !== new URL(request.url).origin) {
      throw new ShortLinkError("허용되지 않은 요청입니다.", 403);
    }
    const user = await getAuthenticatedUser(await createClient());
    if (!user) throw new ShortLinkError("로그인이 필요합니다.", 401);
    const { courseId } = await params;
    if (!z.uuid().safeParse(courseId).success) throw new ShortLinkError("강의 UUID가 올바르지 않습니다.", 400);
    const membership = await requireCourseOperationsMembership(user.id);
    const service = courseFreeChat(createAdminClient(), membership.workspace_id, courseId, (slot, publicUrl) => {
      if (slot === "youtube") expirePublicSalesPage(publicUrl);
      invalidateCourseOperationsList();
    });
    if (request.method === "GET") return Response.json(await service.get(), { headers });
    const body: unknown = await request.json().catch(() => null);
    const state = request.method === "PUT" ? await service.save(body) : await service.switchTo(body);
    return Response.json(state, { headers });
  } catch (error) {
    return Response.json({ message: error instanceof ShortLinkError ? error.message : "무료단톡방1 연결 정보를 처리하지 못했습니다." },
      { status: error instanceof ShortLinkError ? error.status : 500, headers });
  }
}

export { handle as GET, handle as PUT, handle as POST };
