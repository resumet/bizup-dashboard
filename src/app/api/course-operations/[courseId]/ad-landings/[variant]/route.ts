import { parseGtmInput } from "@/lib/course-ad-landings/gtm";
import { randomUUID } from "node:crypto";
import { uploadLandingImage } from "@/lib/course-ad-landings/upload";
import { salesContext } from "@/lib/post-sales/server";
import { COURSE_DOCUMENT_IMAGE_BUCKET, courseDocumentErrorResponse } from "@/lib/course-documents/server";
import { z } from "zod";
import { isLandingImageUrl, isVariant, signupBase, signupSource } from "@/lib/course-ad-landings/model";
import { youtubeId } from "@/lib/post-sales/model";


export async function POST(request: Request, { params }: { params: Promise<{courseId: string; variant: string}> }) {
  try {
    const { courseId, variant } = await params;
    if (!isVariant(variant)) throw new Error("NOT_FOUND");
    const { admin, workspaceId } = await salesContext(courseId);
    const form = await request.formData();
    const title: { landing_title?: string } = variant === "domestic" && form.has("landingTitle")
      ? { landing_title: z.string().trim().max(300, "제목은 300자 이내로 입력해 주세요.").parse(form.get("landingTitle")) }
      : {};
    const published = form.get("published") === "on";
    const current = await admin.from("course_ad_landings").select("revision,gtm_container_id,signup_url,signup_source,cover_image_url,image_url,additional_images,notice,youtube_url").eq("course_id", courseId).eq("variant", variant).maybeSingle();
    if (current.error) throw new Error("랜딩페이지를 불러오지 못했습니다.");
    const conflict = () => Response.json({message:"다른 담당자가 수정했습니다. 새로고침 후 다시 저장해 주세요."}, {status:409});
    if ((current.data?.revision || "") !== form.get("revision")) return conflict();
    const revision = randomUUID();
    const gtm_container_id = parseGtmInput(String(form.get("gtmContainerId") ?? current.data?.gtm_container_id ?? ""));
    if (gtm_container_id === null) return Response.json({message:"GTM 컨테이너 ID를 확인해 주세요."},{status:400});
    const signup_url = signupBase(String(form.get("signupUrl") ?? current.data?.signup_url ?? ""));
    if (form.has("signupUrl") && !signup_url) throw new Error("비즈업클래스 무료 강의 신청 주소를 확인해 주세요.");
    const signup_source = signupSource(variant,String(form.get("signupSource") ?? current.data?.signup_source ?? ""));
    const youtube_url = String(form.get("youtubeUrl") ?? current.data?.youtube_url ?? "").trim();
    if (youtube_url && (youtube_url.length > 2048 || !youtubeId(youtube_url))) throw new Error("유튜브 영상 주소를 확인해 주세요.");
    const file = form.get("file");
    const bucket = admin.storage.from(COURSE_DOCUMENT_IMAGE_BUCKET);
    const prefix = bucket.getPublicUrl(`${workspaceId}/${courseId}/ad-landings/${variant}/`).data.publicUrl;
    const previous = current.data ? [current.data.image_url, ...current.data.additional_images] : [];
    let cover_image_url = current.data?.cover_image_url ?? "";
    let images: string[] = previous;
    if (form.has("images")) {
      images = z.array(z.string()).min(1, "상세 이미지를 선택해 주세요.").parse(JSON.parse(String(form.get("images"))));
      cover_image_url = String(form.get("coverUrl") ?? cover_image_url).trim();
      // Validate and copy the cover with the same ownership rules as detail artwork.
      if (cover_image_url) images.push(cover_image_url);
      const domesticPath = `${workspaceId}/${courseId}/ad-landings/domestic/`;
      const domesticPrefix = bucket.getPublicUrl(domesticPath).data.publicUrl;
      if (images.some(url => !isLandingImageUrl(url, prefix) && !(variant === "google" && isLandingImageUrl(url, domesticPrefix)))) {
        throw new Error("이 랜딩에 올린 이미지를 선택해 주세요.");
      }
      if (variant === "google" && images.some(url => url.startsWith(domesticPrefix))) {
        const { data: source, error } = await admin.from("course_ad_landings").select("cover_image_url,image_url,additional_images")
          .eq("course_id", courseId).eq("variant","domestic").maybeSingle();
        const allowed = new Set(source ? [source.cover_image_url, source.image_url, ...source.additional_images] : []);
        if (error || images.some(url => url.startsWith(domesticPrefix) && !allowed.has(url))) {
          throw new Error("국내매체용 이미지가 변경되었습니다. 다시 복사해 주세요.");
        }
        for (let i = 0; i < images.length; i += 4) {
          await Promise.all(images.slice(i,i+4).map(async (url, offset) => {
            if (!url.startsWith(domesticPrefix)) return;
            const filename = url.slice(domesticPrefix.length);
            const dest = `${workspaceId}/${courseId}/ad-landings/google/${randomUUID()}.${filename.split(".").pop()}`;
            const copied = await bucket.copy(domesticPath + filename, dest);
            if (copied.error) throw new Error("구글 전용 랜딩으로 이미지를 복사하지 못했습니다.");
            images[i+offset] = bucket.getPublicUrl(dest).data.publicUrl;
          }));
        }
      }
      if (cover_image_url) cover_image_url = images.pop()!;
    } else if (file instanceof File && file.size) {
      images = [await uploadLandingImage(file, bucket, workspaceId, courseId, variant), ...previous.slice(1)];
    }
    if (!images.length) throw new Error("상세 이미지를 선택해 주세요.");
    const notice = form.has("notice") ? String(form.get("notice")).trim() : current.data?.notice || "";
    const table = admin.from("course_ad_landings");
    const values = {...title, course_id:courseId, variant, gtm_container_id, signup_url, signup_source, cover_image_url, image_url:images[0], additional_images:images.slice(1), youtube_url, notice, published, revision};
    const mutation = current.data ? table.update(values).eq("course_id",courseId).eq("variant",variant).eq("revision",current.data.revision) : table.insert(values);
    const saved = await mutation.select("revision").maybeSingle();
    if (saved.error?.code === "23505" || (!saved.error && !saved.data)) return conflict();
    if (saved.error) throw new Error("랜딩페이지를 저장하지 못했습니다.");
    return Response.json({revision});
  } catch (error) { return courseDocumentErrorResponse(error); }
}
