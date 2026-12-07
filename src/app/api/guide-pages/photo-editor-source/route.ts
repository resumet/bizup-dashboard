import { prepareCourseDocumentImage } from "@/lib/course-documents/image";
import { guideFailure, guideMutationContext, GuideError } from "@/lib/guide-pages/server";
import { previewUrl } from "@/lib/guide-pages/link-preview";
import { getPublicResponse } from "@/lib/guide-pages/public-response";

export async function POST(request: Request) {
  try {
    await guideMutationContext(request);
    const url = previewUrl((await request.json())?.url);
    if (!url) throw new GuideError("사진 주소를 확인해 주세요.", 400);
    const remote = await getPublicResponse(url, "image/webp,image/jpeg,image/png", AbortSignal.timeout(8000))
      .catch(() => null);
    if (!remote) throw new GuideError("원본 사진을 열 수 없습니다.", 422);
    const { res } = remote;
    try {
      const type = res.headers["content-type"]?.split(";")[0].trim().toLowerCase();
      if (res.statusCode !== 200 || !type || !["image/png", "image/jpeg", "image/webp"].includes(type)) {
        throw new GuideError("원본 JPG, PNG 또는 WebP 사진을 읽을 수 없습니다.", 422);
      }
      const parts: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      for await (const part of res) {
        size += part.length;
        if (size > 10 * 1024 * 1024) throw new GuideError("이미지는 10MB까지 업로드할 수 있습니다.", 400);
        parts.push(new Uint8Array(part));
      }
      const image = await prepareCourseDocumentImage(new File(parts, "photo", { type }))
        .catch(() => { throw new GuideError("사진 파일을 읽을 수 없습니다.", 422); });
      return new Response(new Uint8Array(image.buffer), { headers: {
        "Content-Type": image.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      } });
    } finally { res.destroy(); }
  } catch (error) { return guideFailure(error); }
}
