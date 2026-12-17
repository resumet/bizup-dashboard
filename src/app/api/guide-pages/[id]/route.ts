import { scheduleEditorImageCleanup } from "@/lib/editor-images/cleanup";
import { isDeletedEditorImageError } from "@/lib/editor-images/conflict";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guideMutationContext, guideEditStamp, GuideError, guideFailure, guideId, guideTable } from "@/lib/guide-pages/server";
import { guideHtmlFingerprint } from "@/lib/search/document-input";
import { guideInput } from "@/lib/guide-pages/input";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { admin, workspaceId, user } = await guideMutationContext(request);
    const id = guideId.parse((await params).id);
    const input = guideInput.parse(await request.json());
    const { title, version, shareCard, mode } = input;
    if (shareCard?.imagePath != null) {
      const asset = shareCard.imagePath.split("/").at(-1);
      if (!guideId.safeParse(asset).success || shareCard.imagePath !== `/api/guide-pages/${id}/images/${asset}`) {
        throw new GuideError("이 안내 문서에 업로드한 대표 이미지를 선택해 주세요.", 400);
      }
    }
    const stamp = guideEditStamp(user);
    const body = input.mode === "html" ? { html_source: input.html, html_search_fingerprint: guideHtmlFingerprint(input.html), content: [] } : { content: input.content };
    const changes = { title, ...body, ...stamp, ...(shareCard && {
      share_title: shareCard.title, share_description: shareCard.description, share_image_path: shareCard.imagePath,
    }) };
    const table = admin.from(guideTable);
    const mutation = version === 0
      ? table.insert({ id, workspace_id: workspaceId, editor_mode: mode, created_by: user.id, created_by_name: stamp.updated_by_name, ...changes })
      : table.update({ ...changes, version: version + 1 })
        .eq("id", id).eq("workspace_id", workspaceId).eq("version", version).eq("editor_mode", mode);
    const { data, error } = await mutation.select("version").maybeSingle();
    if (isDeletedEditorImageError(error)) throw new GuideError(error.message, 409);
    if (error && error.code !== "23505") throw error;
    if (!data) throw new GuideError("다른 변경사항이 있습니다. 문서를 다시 열어 주세요.", 409);
    scheduleEditorImageCleanup();
    revalidatePath("/services/guide-pages");
    return Response.json(data);
  } catch (error) { return guideFailure(error); }
}

const deleteInput = z.object({ updatedAt: z.iso.datetime({ offset: true }), shareRevision: z.number().int().nonnegative(), confirmedPublic: z.boolean() });

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { admin, workspaceId } = await guideMutationContext(request);
    const id = guideId.parse((await params).id);
    const confirmation = deleteInput.parse(await request.json());
    const { data, error } = await admin.from(guideTable).delete()
      .eq("workspace_id", workspaceId).eq("id", id).eq("updated_at", confirmation.updatedAt)
      .eq("share_revision", confirmation.shareRevision).eq("share_enabled", confirmation.confirmedPublic)
      .select("id,share_token").maybeSingle();
    if (error) throw error;
    if (!data) throw new GuideError("문서가 변경되었거나 이미 삭제되었습니다. 목록에서 다시 확인해 주세요.", 409);
    scheduleEditorImageCleanup();
    revalidatePath("/services/guide-pages");
    revalidatePath(`/services/guide-pages/${id}`);
    if (data.share_token) revalidatePath(`/public/guide-pages/${data.share_token}`);
    return new Response(null, { status: 204 });
  } catch (error) { return guideFailure(error); }
}
