import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { materialsDriveToken, materialsFolderName, provisionMaterialsDrive } from "@/lib/course-operations/materials-drive";

export const maxDuration = 120;

export async function POST(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const { courseId } = await params;
    if (!z.uuid().safeParse(courseId).success) throw new Error("NOT_FOUND");
    const membership = await requireCourseOperationsMembership(user.id);
    const db = createAdminClient();
    const scope = { id: courseId, workspace_id: membership.workspace_id };
    const { data: course, error } = await db.from("courses")
      .select("name,instructor_name,cohort,free_webinar_at,course_materials_link").match(scope).maybeSingle();
    if (error) throw new Error("강의 정보를 조회하지 못했습니다.");
    if (!course) throw new Error("NOT_FOUND");
    if (course.course_materials_link) return Response.json({ url: course.course_materials_link, existing: true });

    const name = materialsFolderName(course);
    const token = await materialsDriveToken();
    const until = new Date(Date.now() + (maxDuration + 30) * 1000).toISOString();
    const { data: owner, error: claimError } = await db.from("courses")
      .update({ materials_drive_lock_until: until }).match(scope).eq("course_materials_link", "")
      .or(`materials_drive_lock_until.is.null,materials_drive_lock_until.lt.${new Date().toISOString()}`)
      .select("id").maybeSingle();
    if (claimError) throw new Error("드라이브 생성 상태를 저장하지 못했습니다.");
    if (!owner) return Response.json({ message: "이미 드라이브를 생성 중이거나 주소가 등록되었습니다. 잠시 후 다시 확인해 주세요." }, { status: 409 });

    const owned = { ...scope, materials_drive_lock_until: until };
    try {
      const url = await provisionMaterialsDrive(courseId, name, token);
      const { data: saved, error: saveError } = await db.from("courses")
        .update({ course_materials_link: url, updated_at: new Date().toISOString(), materials_drive_lock_until: null })
        .match(owned).eq("course_materials_link", "").select("id").maybeSingle();
      if (saveError || !saved) throw new Error("폴더는 생성되었지만 링크를 저장하지 못했습니다. 강의의 현재 링크를 확인하고 다시 시도해 주세요.");
      return Response.json({ url, existing: false });
    } finally {
      await db.from("courses").update({ materials_drive_lock_until: null }).match(owned);
    }
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
