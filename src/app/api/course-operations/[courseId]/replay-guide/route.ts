import { scheduleEditorImageCleanup } from "@/lib/editor-images/cleanup";
import { isDeletedEditorImageError } from "@/lib/editor-images/conflict";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { courseOperationsApiError } from "@/lib/course-operations/server";
import { salesContext } from "@/lib/post-sales/server";
import { guideSchema } from "@/lib/replay-guide/model";
import { guideState, statusColumns } from "@/lib/replay-guide/server";

const revision = z.number().int().nonnegative();
const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["save", "publish"]), revision, draft: guideSchema }),
  z.object({ action: z.literal("access"), revision: revision.positive(), enabled: z.boolean() }),
  z.object({ action: z.literal("remove"), revision: revision.positive() }),
  z.object({ action: z.literal("applyTemplate"), revision, templateId: z.uuid() }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId } = await params;
    const { admin, workspaceId, course } = await salesContext(courseId);
    const parsed = inputSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ message: "섹션의 내용과 링크 형식을 확인해 주세요." }, { status: 400 });
    let input = parsed.data;
    let appliedDraft;
    if (input.action === "applyTemplate") {
      const { data, error } = await admin.from("course_replay_guide_templates").select("draft")
        .eq("workspace_id", workspaceId).eq("id", input.templateId).maybeSingle();
      if (error) throw new Error("안내문 템플릿을 불러오지 못했습니다.");
      if (!data) return Response.json({ message: "선택한 템플릿을 찾을 수 없습니다." }, { status: 404 });
      appliedDraft = guideSchema.parse(data.draft);
      input = { action: "save", revision: input.revision, draft: appliedDraft };
    }
    if (input.action === "publish") {
      if (input.draft.sections.some(s => s.questions?.some(q => !q.heading || !(q.body || q.images.length || q.link)))) {
        return Response.json({ message: "각 FAQ 질문에 소제목과 답변 내용(글, 이미지 또는 링크)을 입력해 주세요." }, { status: 400 });
      }
      if (!input.draft.title || input.draft.sections.some(s => !s.heading || !(s.body || s.images.length || s.link || s.note || s.questions?.length))) {
        throw new Error("안내문 제목과 각 섹션의 제목·내용을 입력해 주세요.");
      }
    }
    const table = admin.from("course_replay_guides");
    // Keep the token stable when clearing and republishing a guide.
    const origin = process.env.APP_ORIGIN || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : request.url);
    const values = input.action === "remove" ? { draft: { removed: true }, published: null, public_enabled: false }
      : input.action === "access" ? { public_enabled: input.enabled } : {
      draft: input.draft, ...(input.action === "publish" && { published: input.draft, public_enabled: true, public_origin: new URL(origin).origin }),
    };
    let result;
    if (input.revision === 0 && (input.action === "save" || input.action === "publish")) {
      result = await table.insert({ course_id: courseId, ...values, revision: 1 }).select(statusColumns).single();
    } else {
      let update = table.update({ ...values, revision: input.revision + 1 }).eq("course_id", courseId).eq("revision", input.revision);
      if (input.action === "access") update = update.eq("has_publication", true);
      result = await update.select(statusColumns).maybeSingle();
    }
    if (isDeletedEditorImageError(result.error)) return Response.json({ message: result.error.message }, { status: 409 });
    if (result.error?.code === "23505" || (!result.error && !result.data)) {
      return Response.json({ message: "다른 화면에서 안내문이 변경되었습니다. 새로고침 후 다시 시도해 주세요." }, { status: 409 });
    }
    if (result.error) throw new Error(input.action === "remove" ? "안내문을 삭제하지 못했습니다." : "안내문을 저장하지 못했습니다.");
    if (input.action !== "access") scheduleEditorImageCleanup();
    revalidatePath(`/services/course-operations/${courseId}`);
    if (input.action === "remove") revalidatePath(`/services/course-operations/${courseId}/replay-guide`);
    const state = guideState(result.data, course.replay_guide_short_link);
    return Response.json(appliedDraft ? { state, draft: appliedDraft } : state);
  } catch (error) { return courseOperationsApiError(error); }
}
