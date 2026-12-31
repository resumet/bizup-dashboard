import { publishedAdUrls } from "@/lib/course-ad-landings/server";
import { z } from "zod";
import { createShortLink, DuplicateDestinationError, isActiveBizupCourse, ShortLinkError } from "@/lib/short-links/client";
import { syncCourseYoutubeSlot } from "@/lib/short-links/course-youtube-sync";
import { courseFreeChat } from "@/lib/short-links/course-free-chat";
import { courseFieldLinkRequest } from "@/lib/short-links/model";
import { AD_SHORT_LINKS, isAdShortLinkField, CHAT_SHORT_LINKS, ALL_COURSE_LINKS, isChatShortLinkField, isSurveyLinkField, SURVEY_SHORT_LINKS } from "@/lib/short-links/types";
import { surveyOrigin, surveyUrls } from "@/lib/course-operations/chat-survey";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { loadPaymentGuideLink } from "@/lib/post-sales/server";
import { guideState, statusColumns } from "@/lib/replay-guide/server";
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

type Context = { params: Promise<{ courseId: string }> };

async function requireShortLinkCourse(courseId: string) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) throw new ShortLinkError("로그인이 필요합니다.", 401);
  if (!z.uuid().safeParse(courseId).success) throw new ShortLinkError("강의 UUID가 올바르지 않습니다.", 400);
  const membership = await requireCourseOperationsMembership(user.id);
  const admin = createAdminClient();
  const { data: course, error } = await admin.from("courses").select("id,name,google_ad_short_link,naver_ad_short_link,kakao_ad_short_link,free_kakao_room_1_link,free_kakao_room_2_link,course_viewing_link,encore_zoom_url,pre_question_form_link,pre_question_responses_link")
    .eq("id", courseId).eq("workspace_id", membership.workspace_id).maybeSingle();
  if (error) throw new ShortLinkError("강의를 조회하지 못했습니다. 다시 시도해 주세요.", 503);
  if (!course) throw new ShortLinkError("강의를 찾을 수 없습니다.", 404);
  return { course, admin, membership };
}

export async function GET(request: Request, { params }: Context) {
  try {
    if (new URL(request.url).searchParams.get("field") !== "replayGuideShortLink") {
      throw new ShortLinkError("다시보기 안내문 짧은 주소 항목을 확인해 주세요.", 400);
    }
    const { course } = await requireShortLinkCourse((await params).courseId);
    return Response.json({ connected: await isActiveBizupCourse(course.id) }, { headers });
  } catch (error) {
    return Response.json({ message: error instanceof ShortLinkError ? error.message : "BIZUP.im 강의 연결을 확인하지 못했습니다." },
      { status: error instanceof ShortLinkError ? error.status : 500, headers });
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { course, admin, membership } = await requireShortLinkCourse((await params).courseId);
    const body = await request.json().catch(() => null);
    const parsed = issueRequest.safeParse(body);
    if (!parsed.success) return Response.json({ message: "발급할 링크와 연결 주소를 확인해 주세요." }, { status: 400, headers });
    const { field, destination_url: requestedUrl, idempotencyKey, reviewToken } = parsed.data;
    const config = ALL_COURSE_LINKS[field];
    const adColumn = isAdShortLinkField(field) && "persistAdLink" in parsed.data && parsed.data.persistAdLink
      ? `${AD_SHORT_LINKS[field].media}_ad_short_link` as const : null;
    let destination = requestedUrl;
    let surveyToken: string | undefined;
    if (isSurveyLinkField(field)) {
      const { source, column } = SURVEY_SHORT_LINKS[field];
      const { data, error } = await admin.from("course_chat_surveys").select("token,form_short_url,answers_short_url")
        .eq("course_id", course.id).maybeSingle();
      if (error) throw new ShortLinkError("설문 설정을 조회하지 못했습니다.", 503);
      if (!data || requestedUrl !== course[source] || requestedUrl !== surveyUrls(surveyOrigin(request), course.id, data.token)[source]) {
        throw new ShortLinkError("강의에 연결된 설문 주소를 확인하고 새로고침해 주세요.", 409);
      }
      if (data[column]) return Response.json({ short_url: data[column], existing: true }, { headers });
      surveyToken = data.token;
    } else if (isChatShortLinkField(field)) {
      if (isTemporaryFreeChatUrl(course.free_kakao_room_1_link)) throw new ShortLinkError("무료단톡방1에 정식 주소를 저장한 뒤 발급해 주세요.", 409);
      const savedUrl = course[CHAT_SHORT_LINKS[field].column];
      if (!savedUrl || new URL(savedUrl).href !== new URL(requestedUrl).href) throw new ShortLinkError(`${config.sourceLabel} 주소를 먼저 저장해 주세요.`, 409);
      destination = savedUrl;
    } else if (isAdShortLinkField(field)) {
      const urls = await publishedAdUrls(course.id, membership.workspace_id);
      destination = urls[AD_SHORT_LINKS[field].media];
      if (!destination || destination !== requestedUrl) throw new ShortLinkError("공개된 광고 랜딩 주소를 확인하고 다시 시도해 주세요.", 409);
      if (adColumn && course[adColumn]) {
        return Response.json({ short_url: course[adColumn], existing: true }, { headers });
      }
    } else if (field === "paymentGuideShortLink") {
      const guide = await loadPaymentGuideLink(course.id, membership.workspace_id);
      if (guide.failed) throw new ShortLinkError("결제 안내 주소를 확인하지 못했습니다. 다시 시도해 주세요.", 503);
      if (!guide.enabled || !guide.url) throw new ShortLinkError("사후 세일즈 페이지를 공개한 뒤 결제 안내 짧은 주소를 발급해 주세요.", 409);
      if (new URL(requestedUrl).href !== guide.url) throw new ShortLinkError("결제 안내 주소가 변경되었습니다. 새로고침한 뒤 다시 발급해 주세요.", 409);
      destination = guide.url;
    } else if (field === "replayGuideShortLink") {
      const { data, error } = await admin.from("course_replay_guides").select(statusColumns)
        .eq("course_id", course.id).maybeSingle();
      if (error) throw new ShortLinkError("다시보기 안내문을 확인하지 못했습니다. 다시 시도해 주세요.", 503);
      const guide = guideState(data, "");
      if (!guide.enabled || !guide.path) throw new ShortLinkError("다시보기 안내문을 공개한 뒤 짧은 주소를 발급해 주세요.", 409);
      if (new URL(requestedUrl).href !== guide.path) throw new ShortLinkError("다시보기 안내문 주소가 변경되었습니다. 새로고침한 뒤 다시 발급해 주세요.", 409);
      destination = guide.path;
    }
    const nameLabel = field === "freeKakaoRoom1ShortLink" ? config.sourceLabel : config.label;
    const result = await createShortLink({
      course_id: course.id, field, destination_url: destination, name: `${course.name} ${nameLabel}`.slice(0, 120),
      idempotencyKey: idempotencyKey ?? crypto.randomUUID(), reviewToken,
      ...(field === "freeKakaoRoom1ShortLink" ? { youtubeUrl: course.course_viewing_link || null, zoomUrl: course.encore_zoom_url || null } : {}),
    });
    if (isSurveyLinkField(field)) {
      const { column } = SURVEY_SHORT_LINKS[field];
      const { data, error } = await admin.from("course_chat_surveys").update({ [column]: result.short_url })
        .eq("course_id", course.id).eq("token", surveyToken).is(column, null).select("token").maybeSingle();
      if (error) throw new ShortLinkError("발급된 단축 주소를 저장하지 못했습니다. 다시 시도해 주세요.", 500);
      if (!data) throw new ShortLinkError("설문 링크가 변경되었습니다. 새로고침해 주세요.", 409);
    }
    if (adColumn) {
      const {data:saved,error} = await admin.from("courses")
        .update({[adColumn]:result.short_url,updated_at:new Date().toISOString()})
        .eq("workspace_id",membership.workspace_id).eq("id",course.id).eq(adColumn,"").select("id").maybeSingle();
      if (error) throw new ShortLinkError("발급된 광고 단축링크를 저장하지 못했습니다. 다시 시도해 주세요.",500);
      if (!saved) throw new ShortLinkError("다른 담당자가 단축링크를 저장했습니다. 새로고침해 주세요.",409);
      invalidateCourseOperationsList();
    }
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
