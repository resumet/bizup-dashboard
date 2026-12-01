import { z } from "zod";
import {
  intakeMember,
  intakeApiError,
  memberIntake,
  newShareToken,
  removePhotos,
  tokenHash,
} from "@/lib/instructor-intake/server";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  action: z.enum(["close", "open", "rotate", "stop"]),
  revision: z.number().int().min(0),
});
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ intakeId: string }> },
) {
  try {
    const { workspaceId } = await intakeMember();
    const { intakeId } = await params;
    const row = await memberIntake(workspaceId, intakeId);
    const input = schema.parse(await request.json());
    const token =
      input.action === "rotate" || input.action === "stop" ? newShareToken() : row.access_token;
    const { data, error } = await createAdminClient()
      .from("instructor_intakes")
      .update({
        share_enabled: input.action === "open" || input.action === "rotate",
        access_token: token,
        access_token_hash: tokenHash(token),
      })
      .eq("id", row.id)
      .eq("workspace_id", workspaceId)
      .eq("revision", input.revision)
      .select("access_token,share_enabled,revision")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("CONFLICT");
    return Response.json({ ok: true, token: data.access_token, enabled: data.share_enabled, revision: data.revision }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return intakeApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ intakeId: string }> },
) {
  try {
    const { workspaceId } = await intakeMember();
    const { intakeId } = await params;
    const row = await memberIntake(workspaceId, intakeId);
    const { data, error } = await createAdminClient()
      .from("instructor_intakes")
      .delete()
      .eq("id", row.id)
      .eq("workspace_id", workspaceId)
      .select("id,photo_paths")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("NOT_FOUND");
    const imagePaths = Object.values(row.image_paths).flat();
    await removePhotos([...(data.photo_paths ?? []), ...imagePaths]);
    return Response.json({ ok: true });
  } catch (error) {
    return intakeApiError(error);
  }
}
