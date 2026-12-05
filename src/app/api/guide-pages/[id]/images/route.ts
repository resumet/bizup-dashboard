import { randomUUID } from "node:crypto";
import { registerEditorImageUpload } from "@/lib/editor-images/cleanup";
import { guideBucket, guideMutationContext, guideFailure, guideId } from "@/lib/guide-pages/server";
import { readGuideImage } from "@/lib/guide-pages/image-upload";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { admin, workspaceId } = await guideMutationContext(request);
    const id = guideId.parse((await params).id);
    const image = await readGuideImage(request);
    const asset = randomUUID();
    const path = `${workspaceId}/${id}/${asset}.webp`;
    await registerEditorImageUpload(guideBucket, path, request.url);
    const { error } = await admin.storage.from(guideBucket).upload(path, image.buffer, { contentType: image.contentType });
    if (error) throw error;
    return Response.json({ url: new URL(`/api/guide-pages/${id}/images/${asset}`, request.url).href }, { status: 201 });
  } catch (error) { return guideFailure(error); }
}
