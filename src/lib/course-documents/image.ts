import "server-only";

import sharp from "sharp";
import { validateCourseDocumentImageFile } from "./image-file";

export async function prepareCourseDocumentImage(file: File) {
  validateCourseDocumentImageFile(file);
  try {
    const buffer = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 2_400, height: 2_400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();
    return { buffer, contentType: "image/webp", extension: "webp" } as const;
  } catch {
    throw new Error("이미지 파일이 손상되었거나 지원하지 않는 형식입니다.");
  }
}
