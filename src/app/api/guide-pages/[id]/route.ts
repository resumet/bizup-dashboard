import { scheduleEditorImageCleanup } from "@/lib/editor-images/cleanup";
import { isDeletedEditorImageError } from "@/lib/editor-images/conflict";
import { revalidatePath } from "next/cache";
import { guideMutationContext, GuideError, guideFailure, guideId, guideInput, guideTable } from "@/lib/guide-pages/server";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { admin, workspaceId } = await guideMutationContext(request);
    const id = guideId.parse((await params).id);
    const { title, content, version, shareCard } = guideInput.parse(await request.json());
    if (shareCard?.imagePath != null) {
      const asset = shareCard.imagePath.split("/").at(-1);
      if (!guideId.safeParse(asset).success || shareCard.imagePath !== `/api/guide-pages/${id}/images/${asset}`) {
        throw new GuideError("이 안내 문서에 업로드한 대표 이미지를 선택해 주세요.", 400);
      }
    }
    const changes = { title, content, ...(shareCard && {
      share_title: shareCard.title, share_description: shareCard.description, share_image_path: shareCard.imagePath,
    }) };
    const table = admin.from(guideTable);
    const mutation = version === 0
      ? table.insert({ id, workspace_id: workspaceId, ...changes })
      : table.update({ ...changes, version: version + 1, updated_at: new Date().toISOString() })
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
