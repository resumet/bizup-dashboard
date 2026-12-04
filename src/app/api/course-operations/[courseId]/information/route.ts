import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { courseOperationsApiError, requireCourseOperationsUser, requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import { parseInformationChange } from "@/lib/course-operations/information";
import { isDriveFolderLink } from "@/lib/post-sales/model";

const folderChange = z.object({
  revision: z.number().int().nonnegative(),
  url: z.string().trim().max(2048).refine(value => !value || isDriveFolderLink(value), "Google 드라이브 폴더의 공유 주소를 입력해 주세요."),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const { workspace_id } = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    if (!z.uuid().safeParse(courseId).success) throw new Error("NOT_FOUND");
    const body = await request.json();
    if (body?.section === "giftFolder") {
      const { revision, url } = folderChange.parse(body);
      const { data, error } = await createAdminClient().from("courses")
        .update({ paid_course_gift_folder_link: url, course_info_revision: revision + 1 })
        .eq("id", courseId).eq("workspace_id", workspace_id).eq("course_info_revision", revision)
        .select("course_info_revision").maybeSingle();
      if (error) return Response.json({ message: "선물 폴더 주소를 저장하지 못했습니다." }, { status: 500 });
      if (!data) return Response.json({ message: "강의 정보가 변경되었거나 접근할 수 없습니다. 새로고침 후 다시 시도해 주세요." }, { status: 409 });
      return Response.json({ revision: data.course_info_revision });
    }
    const { section, revision, rows } = parseInformationChange(body);
    const { data, error } = await createAdminClient().rpc("save_course_information", {
      p_course: courseId, p_workspace: workspace_id, p_revision: revision, p_section: section, p_rows: rows,
    });
    if (error) return Response.json({ message: "강의 정보를 저장하지 못했습니다." }, { status: 500 });
    if (data === null) return Response.json({ message: "강의 정보가 변경되었거나 접근할 수 없습니다. 새로고침 후 다시 시도해 주세요." }, { status: 409 });
    if (section === "options") invalidateCourseOperationsList();
    return Response.json({ revision: data, rows });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const message = error.issues[0]?.message ?? "";
      return Response.json({ message: /[가-힣]/u.test(message) ? message : "입력값의 길이와 형식을 확인해 주세요." }, { status: 400 });
    }
    return courseOperationsApiError(error);
  }
}
