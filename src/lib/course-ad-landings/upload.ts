import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { validateCourseDocumentImageFile } from "@/lib/course-documents/image-file";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Variant } from "./model";

export async function uploadLandingImage(file: File, bucket: ReturnType<SupabaseClient["storage"]["from"]>,
  workspaceId: string, courseId: string, variant: Variant) {
  validateCourseDocumentImageFile(file);
  if (file.size > 4_000_000) throw new Error("이미지 한 장당 4MB 이하로 선택해 주세요.");
  const data = await sharp(Buffer.from(await file.arrayBuffer()), {limitInputPixels:60_000_000}).rotate()
    .resize({width:1600, withoutEnlargement:true}).webp({quality:85, effort:5, smartSubsample:true}).toBuffer();
  const path = `${workspaceId}/${courseId}/ad-landings/${variant}/${randomUUID()}.webp`;
  const {error} = await bucket.upload(path, data, {contentType:"image/webp"});
  if (error) throw new Error("상세 이미지를 업로드하지 못했습니다.");
  return bucket.getPublicUrl(path).data.publicUrl;
}
