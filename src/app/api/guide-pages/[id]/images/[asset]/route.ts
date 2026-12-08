import { createAdminClient } from "@/lib/supabase/admin";
import { guideBucket, guideContext, guideEditStamp, guideFailure, guideId, guideMutationContext, guideTable } from "@/lib/guide-pages/server";
import { readGuideImage } from "@/lib/guide-pages/image-upload";
import { guideUsesImage } from "@/lib/guide-pages/images";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; asset: string }> }) {
  const { id, asset } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  const missing = () => new Response(null, { status: 404, headers });
  if (![id, asset].every(value => guideId.safeParse(value).success)) return missing();
  const db = createAdminClient();
  const { data, error } = await db.from(guideTable).select("workspace_id,content")
    .eq("id", id).eq("share_enabled", true).maybeSingle();
  if (error) throw error;
  let workspace: string;
  if (data && guideUsesImage(data.content, `/api/guide-pages/${id}/images/${asset}`)) {
    workspace = data.workspace_id;
  } else {
    try { workspace = (await guideContext()).workspaceId; }
    catch { return missing(); }
  }
  // An edited photo keeps its URL; always read the current private object.
  const image = await db.storage.from(guideBucket).download(`${workspace}/${id}/${asset}.webp`, { cacheNonce: crypto.randomUUID() });
  if (image.error || !image.data) return missing();
  return new Response(image.data, { headers: { ...headers, "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff" } });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string; asset: string }> }) {
  try {
    const { admin, workspaceId, user } = await guideMutationContext(request);
    const { id, asset } = await params;
    const path = `${workspaceId}/${guideId.parse(id)}/${guideId.parse(asset)}.webp`;
    const image = await readGuideImage(request);
    const { error } = await admin.storage.from(guideBucket).update(path, image.buffer, {
      contentType: image.contentType, cacheControl: "0", upsert: false,
    });
    if (error) throw error;
    const stamp = await admin.from(guideTable).update(guideEditStamp(user)).eq("id", id).eq("workspace_id", workspaceId);
    if (stamp.error) throw stamp.error;
    return new Response(null, { status: 204 });
  } catch (error) { return guideFailure(error); }
}
