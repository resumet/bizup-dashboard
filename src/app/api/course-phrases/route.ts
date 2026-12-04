import { z } from "zod";
import { variableError } from "@/lib/course-phrases/model";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createClient } from "@/lib/supabase/server";

const content = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().max(20000).refine(value => !!value.trim()),
});
const identity = z.object({ id: z.uuid(), revision: z.int().positive() });
const columns = "id,title,body,revision";

async function mutate(request: Request) {
  try {
    const db = await createClient();
    const user = await requireCourseOperationsUser(db);
    const { workspace_id } = await requireCourseOperationsMembership(user.id);
    const input: unknown = await request.json().catch(() => null);
    const table = db.from("course_phrase_templates");
    const key = identity.safeParse(input);
    if (request.method !== "POST" && !key.success) return Response.json({ message: "문구를 다시 선택해 주세요." }, { status: 400 });
    let query;
    if (request.method === "DELETE" && key.success) {
      query = table.delete().eq("workspace_id", workspace_id).eq("id", key.data.id).eq("revision", key.data.revision);
    } else {
      const parsed = content.safeParse(input);
      if (!parsed.success) return Response.json({ message: "문구 이름(1~120자)과 본문(1~20,000자)을 확인해 주세요." }, { status: 400 });
      const message = variableError(parsed.data.body);
      if (message) return Response.json({ message }, { status: 400 });
      query = request.method === "PATCH" && key.success
        ? table.update({ ...parsed.data, revision: key.data.revision + 1 }).eq("workspace_id", workspace_id).eq("id", key.data.id).eq("revision", key.data.revision)
        : table.insert({ ...parsed.data, workspace_id });
    }
    const { data, error } = await query.select(columns).maybeSingle();
    if (error) return Response.json({ message: "문구 변경사항을 저장하지 못했습니다." }, { status: 500 });
    if (!data) return Response.json({ message: "다른 사용자가 문구를 변경했습니다. 새로고침 후 다시 시도해 주세요." }, { status: 409 });
    return Response.json({ template: data }, { status: request.method === "POST" ? 201 : 200 });
  } catch (error) { return courseOperationsApiError(error); }
}

export { mutate as POST, mutate as PATCH, mutate as DELETE };
