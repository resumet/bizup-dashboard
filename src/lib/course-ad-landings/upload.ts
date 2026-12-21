import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Variant } from "./model";

const maxDecodedPixels = 60_000_000;
const pixelLimitMessage = "이미지 한 장 또는 GIF 한 프레임이 60,000,000픽셀을 초과합니다. 가로나 세로 크기를 줄여 주세요.";

async function prepareLandingImage(input: Buffer, isGif: boolean) {
  // A GIF frame may cover only a small part of its declared playback canvas.
  const gifCanvasPixels = isGif && input.length >= 10 ? input.readUInt16LE(6) * input.readUInt16LE(8) : 0;
  if (gifCanvasPixels > maxDecodedPixels) {
    throw new Error(pixelLimitMessage);
  }
  try {
    const options = { limitInputPixels: maxDecodedPixels };
    if (isGif) {
      // With only the first page selected, height is the canvas height of one frame.
      const { width, height, pages = 1 } = await sharp(input, options).metadata();
      if (Math.max(width * height, gifCanvasPixels) * pages > maxDecodedPixels) {
        return { data: input, extension: "gif" };
      }
    }
    const image = sharp(input, { ...options, animated: isGif });
    const data = await (isGif ? image : image.rotate())
      .resize({ width: 1600, withoutEnlargement: true })
      .webp({ quality: 85, effort: 5, smartSubsample: true })
      .toBuffer();
    return { data, extension: "webp" };
  } catch (error) {
    if (error instanceof Error && error.message.includes("pixel limit")) {
      throw new Error(pixelLimitMessage);
    }
    throw new Error("이미지를 읽지 못했습니다. 파일이 손상되었는지 확인해 주세요.");
  }
}

export async function uploadLandingImage(file: File, bucket: ReturnType<SupabaseClient["storage"]["from"]>,
  workspaceId: string, courseId: string, variant: Variant | "warmup") {
  if (file.size > 4_000_000) throw new Error("이미지 한 장당 4MB 이하로 선택해 주세요.");
  const input = Buffer.from(await file.arrayBuffer());
  const signature = input.toString("latin1", 0, 6);
  const isGif = signature === "GIF87a" || signature === "GIF89a";
  if (!isGif && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("JPG, PNG, WebP, GIF 이미지를 선택해 주세요.");
  }
  const { data, extension } = await prepareLandingImage(input, isGif);
  const folder = variant === "warmup" ? "warmup" : "ad-landings/" + variant;
  const path = `${workspaceId}/${courseId}/${folder}/${randomUUID()}.${extension}`;
  const { error } = await bucket.upload(path, data, { contentType: `image/${extension}` });
  if (error) throw new Error("상세 이미지를 업로드하지 못했습니다.");
  return bucket.getPublicUrl(path).data.publicUrl;
}
