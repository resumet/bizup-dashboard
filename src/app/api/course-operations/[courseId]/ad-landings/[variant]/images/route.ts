import { salesContext } from "@/lib/post-sales/server";
import { COURSE_DOCUMENT_IMAGE_BUCKET, courseDocumentErrorResponse } from "@/lib/course-documents/server";
import { isVariant } from "@/lib/course-ad-landings/model";
import { uploadLandingImage } from "@/lib/course-ad-landings/upload";

export async function POST(request: Request, { params }: {params:Promise<{courseId:string;variant:string}>}) {
  try {
    const {courseId, variant} = await params;
    if (!isVariant(variant)) throw new Error("NOT_FOUND");
    const {admin, workspaceId} = await salesContext(courseId);
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new Error("이미지를 선택해 주세요.");
    const url = await uploadLandingImage(file, admin.storage.from(COURSE_DOCUMENT_IMAGE_BUCKET), workspaceId, courseId, variant);
    return Response.json({url});
  } catch (error) { return courseDocumentErrorResponse(error); }
}
