import { z } from "zod";
import { isDeletedEditorImageError } from "@/lib/editor-images/conflict";
import { courseOperationsApiError } from "@/lib/course-operations/server";
import { salesContext } from "@/lib/post-sales/server";
import { guideSchema } from "@/lib/replay-guide/model";

type Context = { params: Promise<{ courseId: string }> };
const templateInput = z.object({ name: z.string().trim().min(1).max(120), draft: guideSchema });

export async function GET(_request: Request, { params }: Context) {
  try {
    const { admin, workspaceId } = await salesContext((await params).courseId);
    const { data, error } = await admin.from("course_replay_guide_templates").select("id,name")
      .eq("workspace_id", workspaceId).order("name");
    if (error) throw new Error("안내문 템플릿 목록을 불러오지 못했습니다.");
    return Response.json(data);
  } catch (error) { return courseOperationsApiError(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { admin, workspaceId } = await salesContext((await params).courseId);
    const parsed = templateInput.safeParse(await request.json());
    if (!parsed.success) return Response.json({ message: "템플릿 이름과 안내문 내용을 확인해 주세요." }, { status: 400 });
    const { name, draft } = parsed.data;
    const { error } = await admin.from("course_replay_guide_templates").insert({ workspace_id: workspaceId, name, draft });
    if (isDeletedEditorImageError(error)) return Response.json({ message: error.message }, { status: 409 });
    if (error?.code === "23505") return Response.json({ message: "같은 이름의 템플릿이 있습니다. 다른 이름을 입력해 주세요." }, { status: 409 });
    if (error) throw new Error("안내문 템플릿을 등록하지 못했습니다.");
    return new Response(null, { status: 201 });
  } catch (error) { return courseOperationsApiError(error); }
}
