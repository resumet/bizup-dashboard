import { createAdminClient } from "@/lib/supabase/admin";
import { guideBucket, guideContext, guideId, guideTable } from "@/lib/guide-pages/server";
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
  const image = await db.storage.from(guideBucket).download(`${workspace}/${id}/${asset}.webp`);
  if (image.error || !image.data) return missing();
  return new Response(image.data, { headers: { ...headers, "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff" } });
}
