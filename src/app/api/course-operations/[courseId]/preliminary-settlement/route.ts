import { authorizeCourseSettlement, settlementError } from "@/lib/course-settlements/server";
import { loadPreliminarySettlement } from "@/lib/course-settlements/preliminary-server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(_: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });
  try {
    const { courseId } = await params;
    const { admin, workspaceId } = await authorizeCourseSettlement(courseId, user.id);
    const result = await loadPreliminarySettlement(admin, courseId, workspaceId);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return settlementError(error);
  }
}
