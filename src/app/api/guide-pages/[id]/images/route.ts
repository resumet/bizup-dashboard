import { randomUUID } from "node:crypto";
import { prepareCourseDocumentImage } from "@/lib/course-documents/image";
import { guideBucket, guideMutationContext, GuideError, guideFailure, guideId } from "@/lib/guide-pages/server";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { admin, workspaceId } = await guideMutationContext(request);
    const id = guideId.parse((await params).id);
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new GuideError("이미지를 선택해 주세요.", 400);
    const image = await prepareCourseDocumentImage(file).catch((error: Error) => { throw new GuideError(error.message, 400); });
    const asset = randomUUID();
    const { error } = await admin.storage.from(guideBucket).upload(`${workspaceId}/${id}/${asset}.webp`, image.buffer, { contentType: image.contentType });
    if (error) throw error;
    return Response.json({ url: new URL(`/api/guide-pages/${id}/images/${asset}`, request.url).href }, { status: 201 });
  } catch (error) { return guideFailure(error); }
}
