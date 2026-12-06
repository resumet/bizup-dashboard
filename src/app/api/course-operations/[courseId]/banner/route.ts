import { COURSE_BANNER_BUCKET } from "@/lib/course-operations/banner";
import {
  courseOperationsApiError,
  requireCourseOperationsMembership,
  requireCourseOperationsUser,
} from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Banner URLs carry ?v=<courses.updated_at>, and every banner change updates
// that timestamp, so a versioned response never changes and can be cached
// for good. Unversioned URLs keep a short cache.
const VERSIONED_CACHE = "private, max-age=31536000, immutable";
const UNVERSIONED_CACHE = "private, max-age=300";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const supabase = await createClient();
  try {
    const [user, { courseId }] = await Promise.all([
      requireCourseOperationsUser(supabase),
      params,
    ]);
    const admin = createAdminClient();
    // Look up the course alongside the membership check; the workspace match
    // below keeps the response limited to the caller's workspace.
    const [membership, { data: course, error }] = await Promise.all([
      requireCourseOperationsMembership(user.id),
      admin
        .from("courses")
        .select("banner_image_path,workspace_id")
        .eq("id", courseId)
        .maybeSingle(),
    ]);
    if (error) throw new Error(`강의 조회 실패: ${error.code}`);
    if (!course?.banner_image_path || course.workspace_id !== membership.workspace_id) {
      throw new Error("NOT_FOUND");
    }

    const { data, error: downloadError } = await admin.storage
      .from(COURSE_BANNER_BUCKET)
      .download(course.banner_image_path);
    if (downloadError || !data) throw new Error("배너 이미지를 찾을 수 없습니다.");

    return new Response(await data.arrayBuffer(), {
      headers: {
        "Cache-Control": new URL(request.url).searchParams.get("v")
          ? VERSIONED_CACHE
          : UNVERSIONED_CACHE,
        "Content-Type": data.type || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
