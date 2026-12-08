import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { guideMutationContext, guideEditStamp, GuideError, guideFailure, guideId, guideTable } from "@/lib/guide-pages/server";

const shareInput = z.object({ action: z.enum(["open", "close", "stop"]), revision: z.number().int().nonnegative() });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { admin, workspaceId, user } = await guideMutationContext(request);
    const id = guideId.parse((await params).id);
    const { action, revision } = shareInput.parse(await request.json());
    const table = admin.from(guideTable);
    const current = await table.select("share_token").eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
    if (current.error) throw current.error;
    if (!current.data) throw new GuideError("안내 문서를 찾을 수 없습니다.", 404);
    const token = action === "stop" ? null : current.data.share_token ?? (action === "open" ? randomUUID() : null);
    const { data, error } = await table.update({ ...guideEditStamp(user), share_token: token, share_enabled: action === "open", share_revision: revision + 1 })
      .eq("id", id).eq("workspace_id", workspaceId).eq("share_revision", revision)
      .select("share_token,share_enabled,share_revision").maybeSingle();
    if (error) throw error;
    if (!data) throw new GuideError("공유 설정이 변경되었습니다. 다시 확인해 주세요.", 409);
    revalidatePath("/services/guide-pages");
    return Response.json({ token: data.share_token ?? "", enabled: data.share_enabled, revision: data.share_revision });
  } catch (error) { return guideFailure(error); }
}
