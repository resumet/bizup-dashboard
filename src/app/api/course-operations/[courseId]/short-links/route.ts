import { z } from "zod";
import { createShortLink, ShortLinkError } from "@/lib/short-links/client";
import { courseFieldLinkRequest, shortLinkInputSchema } from "@/lib/short-links/model";
import { CHAT_SHORT_LINKS, FIELD_SHORT_LINKS, isChatShortLinkField } from "@/lib/short-links/types";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { loadPaymentGuideLink } from "@/lib/post-sales/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await getAuthenticatedUser(await createClient());
    if (!user) return Response.json({ message: "로그인이 필요합니다." }, { status: 401, headers });
    const { courseId } = await params;
    if (!z.string().uuid().safeParse(courseId).success) return Response.json({ message: "강의 UUID가 올바르지 않습니다." }, { status: 400, headers });
    const body = await request.json().catch(() => null);
    const parsed = shortLinkInputSchema.omit({ course_id: true }).or(courseFieldLinkRequest.omit({ course_id: true })).safeParse(body);
    if (!parsed.success) return Response.json({ message: "유형 식별자, 연결 주소와 이름을 확인해 주세요." }, { status: 400, headers });
    const membership = await requireCourseOperationsMembership(user.id);
    const admin = createAdminClient();
    const { data: course, error } = await admin.from("courses").select("id,name,free_kakao_room_1_link,free_kakao_room_2_link").eq("id", courseId).eq("workspace_id", membership.workspace_id).maybeSingle();
    if (error) throw new Error("course_lookup_failed");
    if (!course) return Response.json({ message: "강의를 찾을 수 없습니다." }, { status: 404, headers });
    if ("field" in parsed.data) {
      const { field, destination_url: requestedUrl, idempotencyKey } = parsed.data;
      const config = FIELD_SHORT_LINKS[field];
      let destination = requestedUrl;
      if (isChatShortLinkField(field)) {
        if (isTemporaryFreeChatUrl(course.free_kakao_room_1_link)) throw new ShortLinkError("무료단톡방1에 정식 주소를 저장한 뒤 발급해 주세요.", 409);
        const savedUrl = course[CHAT_SHORT_LINKS[field].column];
        if (!savedUrl || new URL(savedUrl).href !== new URL(requestedUrl).href) throw new ShortLinkError(`${config.sourceLabel} 주소를 먼저 저장해 주세요.`, 409);
        destination = savedUrl;
      } else if (field === "paymentGuideShortLink") {
        const guide = await loadPaymentGuideLink(course.id, membership.workspace_id);
        if (guide.failed) throw new ShortLinkError("결제 안내 주소를 확인하지 못했습니다. 다시 시도해 주세요.", 503);
        if (!guide.enabled || !guide.url) throw new ShortLinkError("사후 세일즈 페이지를 공개한 뒤 결제 안내 짧은 주소를 발급해 주세요.", 409);
        if (new URL(requestedUrl).href !== guide.url) throw new ShortLinkError("결제 안내 주소가 변경되었습니다. 새로고침한 뒤 다시 발급해 주세요.", 409);
        destination = guide.url;
      }
      const nameLabel = field === "freeKakaoRoom1ShortLink" ? config.sourceLabel : config.label;
      const result = await createShortLink({ course_id: course.id, field, destination_url: destination, name: `${course.name} ${nameLabel}`.slice(0, 120), idempotencyKey });
      if (field === "freeKakaoRoom1ShortLink") {
        const { data: saved, error: saveError } = await admin.from("courses")
          .update({ free_kakao_room_1_short_link: result.short_url, updated_at: new Date().toISOString() })
          .eq("id", course.id).eq("workspace_id", membership.workspace_id)
          .eq("free_kakao_room_1_link", destination).select("id").maybeSingle();
        if (saveError) throw new ShortLinkError("단축주소를 발급했지만 강의에 저장하지 못했습니다. 다시 눌러 기존 주소를 저장해 주세요.", 500);
        if (!saved) throw new ShortLinkError("무료단톡방1 주소가 변경되었습니다. 새로고침한 뒤 다시 발급해 주세요.", 409);
      }
      return Response.json(result, { status: result.existing ? 200 : 201, headers });
    }
    const result = await createShortLink({ ...parsed.data, course_id: course.id });
    return Response.json(result, { status: result.existing ? 200 : 201, headers });
  } catch (error) {
    return Response.json({ message: error instanceof ShortLinkError ? error.message : "짧은 주소 발급 요청을 처리하지 못했습니다." }, { status: error instanceof ShortLinkError ? error.status : 500, headers });
  }
}
