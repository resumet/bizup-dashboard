import {
  assertLinkableItems,
  courseOperationsApiError,
  replaceCourseChildren,
  replaceCourseLinks,
  requireCourseOperationsMembership,
  requireCourseOperationsUser,
} from "@/lib/course-operations/server";
import { parseCourseOperationsInput } from "@/lib/course-operations/validation";
import { defaultPaidOptions } from "@/lib/course-operations/pricing";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import { expirePublicSalesPage } from "@/lib/post-sales/public-cache";
import { syncCourseYoutubeSlot } from "@/lib/short-links/course-youtube-sync";
import {
  readCourseOperationsRequest,
  removeCourseBanner,
  uploadCourseBanner,
} from "@/lib/course-operations/banner-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  deleteCourseScheduleDraft,
  loadCourseScheduleDraft,
} from "@/lib/course-schedule-planner/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  let courseId: string | null = null;
  let uploadedBannerPath = "";
  try {
    const user = await requireCourseOperationsUser(supabase);
    const [membership, requestData] = await Promise.all([
      requireCourseOperationsMembership(user.id),
      readCourseOperationsRequest(request),
    ]);
    const { body, banner } = requestData;
    const bodyRecord =
      typeof body === "object" && body !== null
        ? (body as Record<string, unknown>)
        : {};
    const sourceScheduleDraftId =
      typeof bodyRecord.sourceScheduleDraftId === "string"
        ? bodyRecord.sourceScheduleDraftId.trim()
        : "";
    const sourceScheduleDraft = sourceScheduleDraftId
      ? await loadCourseScheduleDraft(
          membership.workspace_id,
          sourceScheduleDraftId,
        )
      : null;
    if (sourceScheduleDraftId && !sourceScheduleDraft) {
      throw new Error("전환할 예비 강의를 찾을 수 없습니다.");
    }
    if (sourceScheduleDraft?.memo && !user.email) {
      throw new Error("메모 작성자 이메일 정보를 확인할 수 없습니다.");
    }
    const input = parseCourseOperationsInput({ ...bodyRecord, options: bodyRecord.options ?? defaultPaidOptions }, { requireFreeChatUrl: true });
    await assertLinkableItems(membership.workspace_id, input, null);

    const admin = createAdminClient();
    const { data: course, error } = await admin
      .from("courses")
      .insert({
        workspace_id: membership.workspace_id,
        name: input.name,
        instructor_name: input.instructorName,
        instructor_nickname: input.instructorNickname,
        cohort: input.cohort,
        free_webinar_at: input.freeWebinarAt,
        starts_at: input.startsAt,
        early_bird_event: input.earlyBirdEvent,
        first_50_event: input.first50Event,
        course_differentiation: input.courseDifferentiation,
        landing_page_link: input.landingPageLink,
        google_landing_page_link: input.googleLandingPageLink,
        google_landing_page_qr_link: input.googleLandingPageQrLink,
        landing_page_qr_link: input.landingPageQrLink,
        basic_payment_page_link: input.basicPaymentPageLink,
        free_kakao_room_1_link: input.freeKakaoRoom1Link,
        free_kakao_room_1_short_link: input.freeKakaoRoom1ShortLink,
        free_kakao_room_2_link: input.freeKakaoRoom2Link,
        free_kakao_room_2_short_link: input.freeKakaoRoom2ShortLink,
        paid_kakao_room_link: input.paidKakaoRoomLink,
        paid_kakao_room_entry_code: input.paidKakaoRoomEntryCode,
        paid_kakao_room_2_link: input.paidKakaoRoom2Link,
        paid_kakao_room_2_entry_code: input.paidKakaoRoom2EntryCode,
        paid_chat_question_form_link: input.paidChatQuestionFormLink,
        paid_chat_question_responses_link: input.paidChatQuestionResponsesLink,
        communication_room_link: input.communicationRoomLink,
        communication_room_short_link: input.communicationRoomShortLink,
        payment_link: input.paymentLink,
        inquiry_link: input.inquiryLink,
        curriculum_link: input.curriculumLink,
        pre_blog_link_1: input.preBlogLink1,
        pre_blog_link_2: input.preBlogLink2,
        replay_guide_short_link: input.replayGuideShortLink,
        free_gift_short_link: input.freeGiftShortLink,
        payment_guide_short_link: input.paymentGuideShortLink,
        course_viewing_link: input.courseViewingLink,
        encore_zoom_url: input.encoreZoomUrl,
        free_chat_youtube_sync_pending: Boolean(input.courseViewingLink),
        course_materials_link: input.courseMaterialsLink,
        free_gift_folder_link: input.freeGiftFolderLink,
        course_canva_link: input.courseCanvaLink,
        pre_question_form_link: input.preQuestionFormLink,
        pre_question_responses_link: input.preQuestionResponsesLink,
        custom_links: input.customLinks,
        free_address_book_id: input.freeAddressBookId || null,
        required_tasks: input.requiredTasks,
        created_by: user.id,
      })
      .select("id,course_viewing_link,free_kakao_room_1_short_link,free_chat_youtube_sync_pending")
      .single();
    if (error) throw new Error(`강의 생성 실패: ${error.code}`);
    courseId = course.id;

    if (banner.file) {
      uploadedBannerPath = await uploadCourseBanner(
        admin,
        membership.workspace_id,
        course.id,
        banner.file,
      );
      const { error: bannerUpdateError } = await admin
        .from("courses")
        .update({ banner_image_path: uploadedBannerPath })
        .eq("id", course.id);
      if (bannerUpdateError) {
        throw new Error(`배너 이미지 연결 실패: ${bannerUpdateError.code}`);
      }
    }

    await replaceCourseChildren(course.id, input);
    await replaceCourseLinks(membership.workspace_id, course.id, input);
    if (sourceScheduleDraft?.memo) {
      const { error: noteError } = await admin.from("course_notes").insert({
        course_id: course.id,
        content: sourceScheduleDraft.memo,
        created_by: user.id,
        author_email: user.email,
      });
      if (noteError) {
        throw new Error(`예비 강의 메모 이전 실패: ${noteError.code}`);
      }
    }
    await admin.from("audit_logs").insert({
      workspace_id: membership.workspace_id,
      actor_id: user.id,
      event_type: "course_operations.course_created",
      entity_type: "course",
      entity_id: course.id,
      metadata: {
        name: input.name,
        ...(sourceScheduleDraft
          ? { source_schedule_draft_id: sourceScheduleDraft.id }
          : {}),
      },
    });
    if (sourceScheduleDraft) {
      await deleteCourseScheduleDraft(
        membership.workspace_id,
        user.id,
        sourceScheduleDraft.id,
      );
    }
    invalidateCourseOperationsList();
    const youtubeSyncWarning = await syncCourseYoutubeSlot(admin, membership.workspace_id, course.id, course);
    return Response.json({ id: course.id, youtubeSyncWarning }, { status: 201 });
  } catch (error) {
    if (uploadedBannerPath) {
      await removeCourseBanner(createAdminClient(), uploadedBannerPath);
    }
    if (courseId) {
      const { error: deleteError } = await createAdminClient().from("courses").delete().eq("id", courseId);
      if (!deleteError) expirePublicSalesPage();
    }
    return courseOperationsApiError(error);
  }
}
