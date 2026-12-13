import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { salesContext } from "@/lib/post-sales/server";
import { COURSE_DOCUMENT_IMAGE_BUCKET, courseDocumentErrorResponse } from "@/lib/course-documents/server";
import { validateCourseDocumentImageFile } from "@/lib/course-documents/image-file";
import { isVariant } from "@/lib/course-ad-landings/model";
import { kakaoReady } from "@/lib/course-ad-landings/server";

export async function POST(request: Request, { params }: { params: Promise<{courseId: string; variant: string}> }) {
  try {
    const { courseId, variant } = await params;
    if (!isVariant(variant)) throw new Error("NOT_FOUND");
    const { admin, workspaceId } = await salesContext(courseId);
    const form = await request.formData();
    const published = form.get("published") === "on";
    if (published && !kakaoReady()) throw new Error("카카오 REST API 키와 클라이언트 시크릿을 운영 환경에 설정한 뒤 공개해 주세요.");
    const current = await admin.from("course_ad_landings").select("revision,image_url").eq("course_id", courseId).eq("variant", variant).maybeSingle();
    if (current.error) throw new Error("랜딩페이지를 불러오지 못했습니다.");
    const conflict = () => Response.json({message:"다른 담당자가 수정했습니다. 새로고침 후 다시 저장해 주세요."}, {status:409});
    if ((current.data?.revision || "") !== form.get("revision")) return conflict();
    const revision = randomUUID();
    let image_url = current.data?.image_url;
    const file = form.get("file");
    if (file instanceof File && file.size) {
      validateCourseDocumentImageFile(file);
      if (file.size > 4_000_000) throw new Error("4MB 이하의 이미지를 선택해 주세요.");
      const data = await sharp(Buffer.from(await file.arrayBuffer()), {limitInputPixels: 60_000_000}).rotate()
        .resize({width:1600, withoutEnlargement:true}).webp({quality:88}).toBuffer();
      const path = `${workspaceId}/${courseId}/ad-landings/${variant}/${revision}.webp`;
      const bucket = admin.storage.from(COURSE_DOCUMENT_IMAGE_BUCKET);
      const upload = await bucket.upload(path, data, {contentType:"image/webp"});
      if (upload.error) throw new Error("상세 이미지를 업로드하지 못했습니다.");
      image_url = bucket.getPublicUrl(path).data.publicUrl;
    }
    if (!image_url) throw new Error("상세 이미지를 선택해 주세요.");
    const table = admin.from("course_ad_landings");
    const values = {course_id:courseId, variant, image_url, published, revision};
    const mutation = current.data ? table.update(values).eq("course_id",courseId).eq("variant",variant).eq("revision",current.data.revision) : table.insert(values);
    const saved = await mutation.select("revision").maybeSingle();
    if (saved.error?.code === "23505" || (!saved.error && !saved.data)) return conflict();
    if (saved.error) throw new Error("랜딩페이지를 저장하지 못했습니다.");
    return Response.json({revision});
  } catch (error) { return courseDocumentErrorResponse(error); }
}
