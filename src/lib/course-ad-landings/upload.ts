import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Variant } from "./model";

export async function uploadLandingImage(file: File, bucket: ReturnType<SupabaseClient["storage"]["from"]>,
  workspaceId: string, courseId: string, variant: Variant) {
  if (file.size > 4_000_000) throw new Error("이미지 한 장당 4MB 이하로 선택해 주세요.");
  const input = Buffer.from(await file.arrayBuffer());
  const signature = input.toString("ascii", 0, 6);
  const isGif = signature === "GIF87a" || signature === "GIF89a";
  if (!isGif && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("JPG, PNG, WebP, GIF 이미지를 선택해 주세요.");
  }
  const image = sharp(input, { animated: isGif, limitInputPixels: 60_000_000 });
  const data = await (isGif ? image : image.rotate())
    .resize({width:1600, withoutEnlargement:true}).webp({quality:85, effort:5, smartSubsample:true}).toBuffer();
  const path = `${workspaceId}/${courseId}/ad-landings/${variant}/${randomUUID()}.webp`;
  const {error} = await bucket.upload(path, data, {contentType:"image/webp"});
  if (error) throw new Error("상세 이미지를 업로드하지 못했습니다.");
  return bucket.getPublicUrl(path).data.publicUrl;
}
