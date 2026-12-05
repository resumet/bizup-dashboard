import { scheduleEditorImageCleanup } from "@/lib/editor-images/cleanup";
import { isDeletedEditorImageError } from "@/lib/editor-images/conflict";
import { revalidatePath } from "next/cache";
import { guideMutationContext, GuideError, guideFailure, guideId, guideInput, guideTable } from "@/lib/guide-pages/server";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { admin, workspaceId } = await guideMutationContext(request);
    const id = guideId.parse((await params).id);
    const { title, content, version } = guideInput.parse(await request.json());
    const table = admin.from(guideTable);
    const mutation = version === 0
      ? table.insert({ id, workspace_id: workspaceId, title, content })
      : table.update({ title, content, version: version + 1, updated_at: new Date().toISOString() })
        .eq("id", id).eq("workspace_id", workspaceId).eq("version", version);
    const { data, error } = await mutation.select("version").maybeSingle();
    if (isDeletedEditorImageError(error)) throw new GuideError(error.message, 409);
    if (error && error.code !== "23505") throw error;
    if (!data) throw new GuideError("다른 변경사항이 있습니다. 문서를 다시 열어 주세요.", 409);
    scheduleEditorImageCleanup();
    revalidatePath("/services/guide-pages");
    return Response.json(data);
  } catch (error) { return guideFailure(error); }
}
