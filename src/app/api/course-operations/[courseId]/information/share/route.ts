import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";

const shareChange = z.object({ action: z.enum(["open", "close", "stop"]), revision: z.int().nonnegative() });

export async function PATCH(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    if (!z.uuid().safeParse(courseId).success) throw new Error("NOT_FOUND");
    const parsed = shareChange.safeParse(await request.json());
    if (!parsed.success) return Response.json({ message: "공유 설정을 확인해 주세요." }, { status: 400 });
    const { data, error } = await createAdminClient().rpc("set_course_information_share", {
      p_workspace: membership.workspace_id, p_course: courseId, p_action: parsed.data.action, p_revision: parsed.data.revision,
    }).select("token,enabled,revision").maybeSingle();
    if (error) return Response.json({ message: "공유 설정을 저장하지 못했습니다." }, { status: 500 });
    if (!data) return Response.json({ message: "강의 또는 공유 상태가 변경되었습니다. 다시 확인해 주세요." }, { status: 409 });
    return Response.json(data);
  } catch (error) { return courseOperationsApiError(error); }
}
