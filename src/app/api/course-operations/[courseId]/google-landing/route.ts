import {
  courseOperationsApiError,
  requireCourseOperationsMembership,
  requireCourseOperationsUser,
} from "@/lib/course-operations/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const supabase = await createClient();
    const user = await requireCourseOperationsUser(supabase);
    const [{ courseId }, membership] = await Promise.all([
      params,
      requireCourseOperationsMembership(user.id),
    ]);
    const { data: course, error } = await supabase
      .from("courses")
      .select("google_landing_page_link,google_landing_page_qr_link")
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .maybeSingle();
    if (error) throw new Error(`구글 전용 랜딩 조회 실패: ${error.code}`);
    if (!course) throw new Error("NOT_FOUND");
    return Response.json(
      {
        googleLandingPageLink: course.google_landing_page_link ?? "",
        googleLandingPageQrLink: course.google_landing_page_qr_link ?? "",
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
