import { salesContext } from "@/lib/post-sales/server";
import { COURSE_DOCUMENT_IMAGE_BUCKET, courseDocumentErrorResponse } from "@/lib/course-documents/server";
import { isVariant } from "@/lib/course-ad-landings/model";
import { importLandingImages } from "@/lib/course-ad-landings/import-images";

export const maxDuration = 180;

export async function POST(request: Request, { params }: {params:Promise<{courseId:string;variant:string}>}) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:415});
    const {courseId, variant} = await params;
    if (!isVariant(variant)) throw new Error("NOT_FOUND");
    const {admin, workspaceId} = await salesContext(courseId);
    const { url } = await request.json();
    const images = await importLandingImages(url,admin.storage.from(COURSE_DOCUMENT_IMAGE_BUCKET),workspaceId,courseId,variant);
    return Response.json({images});
  } catch (error) { return courseDocumentErrorResponse(error); }
}
