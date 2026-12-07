import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import { guideBucket, guideId, guideTable } from "@/lib/guide-pages/server";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const missing = () => new Response(null, { status: 404, headers });
  if (!guideId.safeParse(token).success) return missing();
  const admin = createAdminClient();
  const { data, error } = await admin.from(guideTable).select("id,workspace_id,share_image_path")
    .eq("share_token", token).eq("share_enabled", true).maybeSingle();
  if (error) throw error;
  if (!data?.share_image_path) return missing();
  const asset = data.share_image_path.split("/").at(-1);
  const photo = await admin.storage.from(guideBucket).download(`${data.workspace_id}/${data.id}/${asset}.webp`);
  if (photo.error || !photo.data) return missing();
  const image = await sharp(Buffer.from(await photo.data.arrayBuffer())).resize({ width: 1200, withoutEnlargement: true })
    .flatten({ background: "#fff" }).jpeg({ quality: 85 }).toBuffer();
  return new Response(new Uint8Array(image), { headers: { ...headers, "Content-Type": "image/jpeg" } });
}
