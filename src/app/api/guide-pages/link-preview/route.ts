import { fetchPreviewMetadata } from "@/lib/guide-pages/link-metadata";
import { previewUrl } from "@/lib/guide-pages/link-preview";
import { guideFailure, guideMutationContext, GuideError } from "@/lib/guide-pages/server";

export async function POST(request: Request) {
  try {
    await guideMutationContext(request);
    const url = previewUrl((await request.json())?.url);
    if (!url) throw new GuideError("링크 주소를 확인해 주세요.", 400);
    const metadata = await fetchPreviewMetadata(url).catch(() => null);
    return Response.json(metadata ?? {});
  } catch (error) { return guideFailure(error); }
}
