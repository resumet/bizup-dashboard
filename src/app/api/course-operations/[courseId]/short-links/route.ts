import { z } from "zod";
import { createShortLink, DuplicateDestinationError, ShortLinkError } from "@/lib/short-links/client";
import { syncCourseYoutubeSlot } from "@/lib/short-links/course-youtube-sync";
import { courseFreeChat } from "@/lib/short-links/course-free-chat";
import { courseFieldLinkRequest } from "@/lib/short-links/model";
import { CHAT_SHORT_LINKS, ISSUABLE_COURSE_LINKS, isChatShortLinkField } from "@/lib/short-links/types";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { loadPaymentGuideLink } from "@/lib/post-sales/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

const requestBody = courseFieldLinkRequest.omit({ course_id: true }).partial({ idempotencyKey: true });
// Previously opened editors identify these three rows by their former provider key.
const legacyFields = { landing: "landingPageQrLink", payment: "paymentLink", aftersales: "freeGiftShortLink" } as const;
const legacyBody = z.object({
  type_key: z.enum(["landing", "payment", "aftersales"]),
  destination_url: requestBody.shape.destination_url,
  name: z.string().trim().min(1).max(120),
}).strict().transform(({ type_key, destination_url }) => ({
  field: legacyFields[type_key], destination_url, idempotencyKey: undefined, reviewToken: undefined,
}));
const issueRequest = requestBody.or(legacyBody);

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await getAuthenticatedUser(await createClient());
    if (!user) return Response.json({ message: "로그인이 필요합니다." }, { status: 401, headers });
    const { courseId } = await params;
    if (!z.string().uuid().safeParse(courseId).success) return Response.json({ message: "강의 UUID가 올바르지 않습니다." }, { status: 400, headers });
    const body = await request.json().catch(() => null);
    const parsed = issueRequest.safeParse(body);
    if (!parsed.success) return Response.json({ message: "발급할 링크와 연결 주소를 확인해 주세요." }, { status: 400, headers });
    const membership = await requireCourseOperationsMembership(user.id);
    const admin = createAdminClient();
    const { data: course, error } = await admin.from("courses").select("id,name,free_kakao_room_1_link,free_kakao_room_2_link,course_viewing_link,encore_zoom_url").eq("id", courseId).eq("workspace_id", membership.workspace_id).maybeSingle();
    if (error) throw new Error("course_lookup_failed");
    if (!course) return Response.json({ message: "강의를 찾을 수 없습니다." }, { status: 404, headers });
    const { field, destination_url: requestedUrl, idempotencyKey, reviewToken } = parsed.data;
    const config = ISSUABLE_COURSE_LINKS[field];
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
    const result = await createShortLink({
      course_id: course.id, field, destination_url: destination, name: `${course.name} ${nameLabel}`.slice(0, 120),
      idempotencyKey: idempotencyKey ?? crypto.randomUUID(), reviewToken,
      ...(field === "freeKakaoRoom1ShortLink" ? { youtubeUrl: course.course_viewing_link || null, zoomUrl: course.encore_zoom_url || null } : {}),
    });
    let youtubeSyncWarning: string | undefined;
    let zoomSyncWarning: string | undefined;
    if (field === "freeKakaoRoom1ShortLink") {
      const syncColumns = "course_viewing_link,encore_zoom_url,free_kakao_room_1_short_link,free_chat_youtube_sync_pending";
      const { data: saved, error: saveError } = await admin.from("courses")
        .update({
          free_kakao_room_1_short_link: result.short_url, updated_at: new Date().toISOString(),
          ...(result.existing && course.course_viewing_link ? { free_chat_youtube_sync_pending: true } : {}),
        })
        .eq("id", course.id).eq("workspace_id", membership.workspace_id)
        .eq("free_kakao_room_1_link", destination).select(syncColumns).maybeSingle();
      if (saveError) throw new ShortLinkError("단축주소를 발급했지만 강의에 저장하지 못했습니다. 다시 눌러 기존 주소를 저장해 주세요.", 500);
      if (!saved) throw new ShortLinkError("무료단톡방1 주소가 변경되었습니다. 새로고침한 뒤 다시 발급해 주세요.", 409);
      let syncCourse = saved;
      // A concurrent live URL save may have finished while the free chat link was still unissued.
      if (!saved.free_chat_youtube_sync_pending && saved.course_viewing_link !== course.course_viewing_link) {
        const { data: latest, error: retryError } = await admin.from("courses")
          .update({ free_chat_youtube_sync_pending: true }).eq("id", course.id).eq("workspace_id", membership.workspace_id)
          .select(syncColumns).single();
        if (retryError) throw new ShortLinkError("짧은 주소를 저장했지만 변경된 유튜브 라이브 주소를 확인하지 못했습니다. 발급을 다시 시도해 주세요.", 503);
        syncCourse = latest;
      }
      youtubeSyncWarning = await syncCourseYoutubeSlot(admin, membership.workspace_id, course.id, syncCourse);
      const zoomChangedDuringIssue = syncCourse.encore_zoom_url !== course.encore_zoom_url;
      if (zoomChangedDuringIssue || (result.existing && syncCourse.encore_zoom_url)) {
        try {
          const changeLink = courseFreeChat(admin, membership.workspace_id, course.id, invalidateCourseOperationsList);
          const latest = await changeLink.get();
          if (latest.link && (!latest.link.slots.zoom || (!result.existing && zoomChangedDuringIssue))) {
            await changeLink.save({
              slot: "zoom", destinationUrl: latest.destinations.zoom || null,
              expectedCourseDestinationUrl: latest.destinations.zoom || null, expectedDestinationUrl: latest.link.slots.zoom,
            });
          }
        } catch {
          zoomSyncWarning = "짧은 주소를 연결했습니다. 변경 링크에서 앵콜 줌 주소를 확인하고 저장해 주세요.";
        }
      }
    }
    const syncWarning = [youtubeSyncWarning, zoomSyncWarning].filter(Boolean).join(" ") || undefined;
    return Response.json({ ...result, youtubeSyncWarning, syncWarning }, { status: result.existing ? 200 : 201, headers });
  } catch (error) {
    if (error instanceof DuplicateDestinationError) {
      return Response.json({
        code: "DUPLICATE_DESTINATION", message: error.message, reviewToken: error.reviewToken,
        existingLinks: error.existingLinks, existingCount: error.existingCount, reviewExpiresAt: error.reviewExpiresAt,
      }, { status: 409, headers });
    }
    return Response.json({ message: error instanceof ShortLinkError ? error.message : "짧은 주소 발급 요청을 처리하지 못했습니다." }, { status: error instanceof ShortLinkError ? error.status : 500, headers });
  }
}
