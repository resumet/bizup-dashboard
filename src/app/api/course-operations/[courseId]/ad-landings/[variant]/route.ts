import { randomUUID } from "node:crypto";
import { uploadLandingImage } from "@/lib/course-ad-landings/upload";
import { salesContext } from "@/lib/post-sales/server";
import { COURSE_DOCUMENT_IMAGE_BUCKET, courseDocumentErrorResponse } from "@/lib/course-documents/server";
import { z } from "zod";
import { isVariant } from "@/lib/course-ad-landings/model";


export async function POST(request: Request, { params }: { params: Promise<{courseId: string; variant: string}> }) {
  try {
    const { courseId, variant } = await params;
    if (!isVariant(variant)) throw new Error("NOT_FOUND");
    const { admin, workspaceId } = await salesContext(courseId);
    const form = await request.formData();
    const published = form.get("published") === "on";
    const current = await admin.from("course_ad_landings").select("revision,image_url,additional_images,notice").eq("course_id", courseId).eq("variant", variant).maybeSingle();
    if (current.error) throw new Error("랜딩페이지를 불러오지 못했습니다.");
    const conflict = () => Response.json({message:"다른 담당자가 수정했습니다. 새로고침 후 다시 저장해 주세요."}, {status:409});
    if ((current.data?.revision || "") !== form.get("revision")) return conflict();
    const revision = randomUUID();
    const file = form.get("file");
    const bucket = admin.storage.from(COURSE_DOCUMENT_IMAGE_BUCKET);
    const prefix = bucket.getPublicUrl(`${workspaceId}/${courseId}/ad-landings/${variant}/`).data.publicUrl;
    const previous = current.data ? [current.data.image_url, ...current.data.additional_images] : [];
    let images: string[] = previous;
    if (form.has("images")) {
      images = z.array(z.string()).min(1, "상세 이미지를 선택해 주세요.").parse(JSON.parse(String(form.get("images"))));
      if (images.some(url => !url.startsWith(prefix) || !/^[0-9a-f-]{36}\.webp$/.test(url.slice(prefix.length)))) {
        throw new Error("이 랜딩에 올린 이미지를 선택해 주세요.");
      }
    } else if (file instanceof File && file.size) {
      images = [await uploadLandingImage(file, bucket, workspaceId, courseId, variant), ...previous.slice(1)];
    }
    if (!images.length) throw new Error("상세 이미지를 선택해 주세요.");
    const notice = form.has("notice") ? String(form.get("notice")).trim() : current.data?.notice || "";
    const table = admin.from("course_ad_landings");
    const values = {course_id:courseId, variant, image_url:images[0], additional_images:images.slice(1), notice, published, revision};
    const mutation = current.data ? table.update(values).eq("course_id",courseId).eq("variant",variant).eq("revision",current.data.revision) : table.insert(values);
    const saved = await mutation.select("revision").maybeSingle();
    if (saved.error?.code === "23505" || (!saved.error && !saved.data)) return conflict();
    if (saved.error) throw new Error("랜딩페이지를 저장하지 못했습니다.");
    return Response.json({revision});
  } catch (error) { return courseDocumentErrorResponse(error); }
}
