import { hasAdminAccess } from "@/lib/admin/access";
import { streamImagePath } from "@/lib/webinar-information/stream-image";
import {
  assertLinkableItems,
  courseOperationsApiError,
  replaceCourseLinks,
  requireCourseOperationsMembership,
  requireCourseOperationsUser,
} from "@/lib/course-operations/server";
import {
  loadMessagesSection,
  loadMessageContent,
  loadSalesSection,
  loadStudentsSection,
  loadVideosSection,
} from "@/lib/course-operations/detail-sections";
import { parseCourseOperationsInput } from "@/lib/course-operations/validation";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";
import { expirePublicSalesPage } from "@/lib/post-sales/public-cache";
import { syncCourseYoutubeSlot } from "@/lib/short-links/course-youtube-sync";
import { courseFreeChat } from "@/lib/short-links/course-free-chat";
import {
  readCourseOperationsRequest,
  removeCourseBanner,
  uploadCourseBanner,
} from "@/lib/course-operations/banner-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type DetailSection =
  | "sales"
  | "students"
  | "messages"
  | "message-content"
  | "videos";

function isDetailSection(value: string | null): value is DetailSection {
  return (
    value === "sales" ||
    value === "students" ||
    value === "messages" ||
    value === "message-content" ||
    value === "videos"
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const startedAt = performance.now();
  const supabase = await createClient();
  let section = "unknown";
  try {
    const selectedSection = new URL(request.url).searchParams.get("section");
    if (!isDetailSection(selectedSection)) {
      return Response.json(
        { message: "불러올 상세 영역이 올바르지 않습니다." },
        { status: 400 },
      );
    }
    section = selectedSection;
    const messageProjectId =
      new URL(request.url).searchParams.get("messageProjectId") ?? "";
    if (
      messageProjectId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
        messageProjectId,
      )
    ) {
      return Response.json({ message: "문자 프로젝트 ID가 올바르지 않습니다." }, { status: 400 });
    }

    const user = await requireCourseOperationsUser(supabase);
    const [{ courseId }, membership] = await Promise.all([
      params,
      requireCourseOperationsMembership(user.id),
    ]);
    const admin = createAdminClient();
    const { data: course, error } = await admin
      .from("courses")
      .select("id,free_address_book_id")
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .maybeSingle();
    if (error) throw new Error(`강의 조회 실패: ${error.code}`);
    if (!course) throw new Error("NOT_FOUND");

    const data =
      selectedSection === "sales"
        ? await loadSalesSection(supabase, courseId)
        : selectedSection === "students"
        ? await loadStudentsSection(
            supabase,
            courseId,
            course.free_address_book_id ?? "",
          )
        : selectedSection === "messages"
          ? await loadMessagesSection(supabase, courseId, messageProjectId)
          : selectedSection === "message-content" && messageProjectId
            ? await loadMessageContent(supabase, courseId, messageProjectId)
            : selectedSection === "videos"
              ? await loadVideosSection(supabase, courseId)
              : (() => {
                  throw new Error("문자 프로젝트를 선택해 주세요.");
                })();
    const durationMs = performance.now() - startedAt;

    console.info(
      JSON.stringify({
        event: "course_detail_section",
        courseId,
        section: selectedSection,
        durationMs: Math.round(durationMs),
      }),
    );
    return Response.json(data, {
      headers: {
        "Cache-Control": "private, no-store",
        "Server-Timing": `course-section;dur=${durationMs.toFixed(1)}`,
      },
    });
  } catch (error) {
    const response = courseOperationsApiError(error);
    response.headers.set(
      "Server-Timing",
      `course-section;dur=${(performance.now() - startedAt).toFixed(1)};desc=${section}`,
    );
    return response;
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const supabase = await createClient();
  let uncommittedBannerPath = "";
  try {
    const user = await requireCourseOperationsUser(supabase);
    const [{ courseId }, membership, requestData] = await Promise.all([
      params,
      requireCourseOperationsMembership(user.id),
      readCourseOperationsRequest(request),
    ]);
    const { body, banner } = requestData;
    const loadedDetailSections =
      typeof body === "object" && body !== null
        ? (body as Record<string, unknown>).loadedDetailSections
        : undefined;
    const replaceSales = !(
      typeof loadedDetailSections === "object" &&
      loadedDetailSections !== null &&
      (loadedDetailSections as Record<string, unknown>).sales === false
    );
    const admin = createAdminClient();
    const { data: course, error: courseError } = await admin
      .from("courses")
      .select("id,banner_image_path,free_kakao_room_1_link,free_kakao_room_1_short_link,encore_zoom_url")
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .maybeSingle();
    if (courseError) throw new Error(`강의 조회 실패: ${courseError.code}`);
    if (!course) throw new Error("NOT_FOUND");
    const writesChatLink = typeof body === "object" && body !== null && "freeKakaoRoom1Link" in body;
    const input = parseCourseOperationsInput(
      typeof body === "object" && body !== null && !writesChatLink ? { ...body, freeKakaoRoom1Link: course.free_kakao_room_1_link } : body,
      { ignoreYoutubeAppearances: true },
    );

    if (banner.file) {
      uncommittedBannerPath = await uploadCourseBanner(
        admin,
        membership.workspace_id,
        courseId,
        banner.file,
      );
    }
    const nextBannerPath = uncommittedBannerPath ||
      (banner.remove ? "" : course.banner_image_path ?? "");

    await assertLinkableItems(membership.workspace_id, input, courseId);
    const writesLiveLink = typeof body === "object" && body !== null && "courseViewingLink" in body;
    const writesZoom = typeof body === "object" && body !== null && "encoreZoomUrl" in body;
    const synchronizeChat = Boolean(writesChatLink && course.free_kakao_room_1_short_link
      && input.freeKakaoRoom1Link !== course.free_kakao_room_1_link && !isTemporaryFreeChatUrl(input.freeKakaoRoom1Link));
    const synchronizeZoom = Boolean(writesZoom && course.free_kakao_room_1_short_link && input.encoreZoomUrl !== course.encore_zoom_url);
    if (synchronizeChat || synchronizeZoom) {
      const changeLink = courseFreeChat(admin, membership.workspace_id, courseId, invalidateCourseOperationsList);
      if (synchronizeChat) await changeLink.save({ slot: "chat", destinationUrl: input.freeKakaoRoom1Link || null, expectedCourseDestinationUrl: course.free_kakao_room_1_link || null });
      if (synchronizeZoom) await changeLink.save({ slot: "zoom", destinationUrl: input.encoreZoomUrl || null, expectedCourseDestinationUrl: course.encore_zoom_url || null });
    }
    const { data: savedCourse, error } = await admin
      .from("courses")
      .update({
        name: input.name,
        instructor_name: input.instructorName,
        ...(typeof body === "object" && body !== null && "instructorNickname" in body
          ? { instructor_nickname: input.instructorNickname } : {}),
        cohort: input.cohort,
        free_webinar_at: input.freeWebinarAt,
        starts_at: input.startsAt,
        ...(replaceSales
          ? {
              early_bird_event: input.earlyBirdEvent,
              first_50_event: input.first50Event,
              course_differentiation: input.courseDifferentiation,
            }
          : {}),
        landing_page_link: input.landingPageLink,
        ...(typeof body === "object" && body !== null && "googleLandingPageLink" in body
          ? { google_landing_page_link: input.googleLandingPageLink } : {}),
        ...(typeof body === "object" && body !== null && "googleLandingPageQrLink" in body
          ? { google_landing_page_qr_link: input.googleLandingPageQrLink } : {}),
        ...(typeof body === "object" && body !== null && "basicPaymentPageLink" in body
          ? { basic_payment_page_link: input.basicPaymentPageLink } : {}),
        ...(typeof body === "object" && body !== null && "landingPageQrLink" in body
          ? { landing_page_qr_link: input.landingPageQrLink } : {}),
        ...(writesChatLink && !synchronizeChat ? { free_kakao_room_1_link: input.freeKakaoRoom1Link } : {}),
        ...(!isTemporaryFreeChatUrl(input.freeKakaoRoom1Link) && typeof body === "object" && body !== null ? {
          ...("freeKakaoRoom1ShortLink" in body ? { free_kakao_room_1_short_link: input.freeKakaoRoom1ShortLink } : {}),
          ...("freeKakaoRoom2Link" in body ? { free_kakao_room_2_link: input.freeKakaoRoom2Link } : {}),
          ...("freeKakaoRoom2ShortLink" in body ? { free_kakao_room_2_short_link: input.freeKakaoRoom2ShortLink } : {}),
        } : {}),
        ...(typeof body === "object" && body !== null && "paidKakaoRoomLink" in body
          ? { paid_kakao_room_link: input.paidKakaoRoomLink }
          : {}),
        ...(typeof body === "object" && body !== null && "paidKakaoRoomEntryCode" in body
          ? { paid_kakao_room_entry_code: input.paidKakaoRoomEntryCode }
          : {}),
        ...(typeof body === "object" && body !== null && "paidChatQuestionFormLink" in body
          ? { paid_chat_question_form_link: input.paidChatQuestionFormLink } : {}),
        ...(typeof body === "object" && body !== null && "paidChatQuestionResponsesLink" in body
          ? { paid_chat_question_responses_link: input.paidChatQuestionResponsesLink } : {}),
        communication_room_link: input.communicationRoomLink,
        payment_link: input.paymentLink,
        inquiry_link: input.inquiryLink,
        curriculum_link: input.curriculumLink,
        pre_blog_link_1: input.preBlogLink1,
        pre_blog_link_2: input.preBlogLink2,
        ...(typeof body === "object" && body !== null ? {
          ...("paidKakaoRoom2Link" in body ? { paid_kakao_room_2_link: input.paidKakaoRoom2Link } : {}),
          ...("paidKakaoRoom2EntryCode" in body ? { paid_kakao_room_2_entry_code: input.paidKakaoRoom2EntryCode } : {}),
          ...("communicationRoomShortLink" in body ? { communication_room_short_link: input.communicationRoomShortLink } : {}),
          ...("replayGuideShortLink" in body ? { replay_guide_short_link: input.replayGuideShortLink } : {}),
          ...("freeGiftShortLink" in body ? { free_gift_short_link: input.freeGiftShortLink } : {}),
          ...("googleAdShortLink" in body ? { google_ad_short_link: input.googleAdShortLink } : {}),
          ...("kakaoAdShortLink" in body ? { kakao_ad_short_link: input.kakaoAdShortLink } : {}),
          ...("naverAdShortLink" in body ? { naver_ad_short_link: input.naverAdShortLink } : {}),
          ...("paymentGuideShortLink" in body ? { payment_guide_short_link: input.paymentGuideShortLink } : {}),
        } : {}),
        ...(writesLiveLink ? { course_viewing_link: input.courseViewingLink, free_chat_youtube_sync_pending: true } : {}),
        ...(writesZoom && !synchronizeZoom ? { encore_zoom_url: input.encoreZoomUrl } : {}),
        course_materials_link: input.courseMaterialsLink,
        ...(typeof body === "object" && body !== null && "freeGiftFolderLink" in body
          ? { free_gift_folder_link: input.freeGiftFolderLink } : {}),
        course_canva_link: input.courseCanvaLink,
        ...(typeof body === "object" && body !== null && "preQuestionFormLink" in body
          ? { pre_question_form_link: input.preQuestionFormLink } : {}),
        ...(typeof body === "object" && body !== null && "preQuestionResponsesLink" in body
          ? { pre_question_responses_link: input.preQuestionResponsesLink } : {}),
        custom_links: input.customLinks,
        free_address_book_id: input.freeAddressBookId || null,
        required_tasks: input.requiredTasks,
        banner_image_path: nextBannerPath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .select("course_viewing_link,encore_zoom_url,free_gift_link,free_kakao_room_1_link,free_kakao_room_1_short_link,free_chat_youtube_sync_pending").single();
    if (error) throw new Error(`강의 저장 실패: ${error.code}`);
    if (writesLiveLink) expirePublicSalesPage(savedCourse.free_gift_link);

    const previousBannerPath = course.banner_image_path ?? "";
    if (previousBannerPath && previousBannerPath !== nextBannerPath) {
      await removeCourseBanner(admin, previousBannerPath);
    }
    uncommittedBannerPath = "";

    await replaceCourseLinks(membership.workspace_id, courseId, input);
    await admin.from("audit_logs").insert({
      workspace_id: membership.workspace_id,
      actor_id: user.id,
      event_type: "course_operations.course_saved",
      entity_type: "course",
      entity_id: courseId,
      metadata: { name: input.name },
    });
    invalidateCourseOperationsList();
    const youtubeSyncWarning = await syncCourseYoutubeSlot(admin, membership.workspace_id, courseId, savedCourse);
    return Response.json({
      id: courseId, courseViewingLink: savedCourse.course_viewing_link, encoreZoomUrl: savedCourse.encore_zoom_url,
      freeKakaoRoom1Link: savedCourse.free_kakao_room_1_link, freeKakaoRoom1ShortLink: savedCourse.free_kakao_room_1_short_link, youtubeSyncWarning,
    });
  } catch (error) {
    if (uncommittedBannerPath) {
      await removeCourseBanner(createAdminClient(), uncommittedBannerPath);
    }
    return courseOperationsApiError(error);
  }
}

export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const supabase = await createClient();
  try {
    const user = await requireCourseOperationsUser(supabase);
    const [{ courseId }, membership] = await Promise.all([
      params,
      requireCourseOperationsMembership(user.id),
    ]);
    if (!hasAdminAccess(user.email, membership.role)) {
      return Response.json(
        { message: "관리자만 강의를 삭제할 수 있습니다." },
        { status: 403 },
      );
    }
    const admin = createAdminClient();
    const { data: course, error: courseError } = await admin
      .from("courses")
      .select("id,name,banner_image_path")
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id)
      .maybeSingle();
    if (courseError) throw new Error(`강의 조회 실패: ${courseError.code}`);
    if (!course) throw new Error("NOT_FOUND");

    const [documentsResult, leadsResult, pdfImportsResult] = await Promise.all([
      admin
        .from("course_documents")
        .select("id,title,status,deleted_at,updated_at")
        .eq("course_id", courseId)
        .eq("workspace_id", membership.workspace_id)
        .order("updated_at", { ascending: false }),
      admin
        .from("course_document_leads")
        .select("document_id")
        .eq("course_id", courseId),
      admin
        .from("course_document_pdf_imports")
        .select("document_id")
        .eq("course_id", courseId),
    ]);
    if (documentsResult.error || leadsResult.error || pdfImportsResult.error) {
      throw new Error(`연결 문서 조회 실패: ${documentsResult.error?.code ?? leadsResult.error?.code ?? pdfImportsResult.error?.code}`);
    }
    const documents = documentsResult.data ?? [];
    const leadDocumentIds = new Set((leadsResult.data ?? []).map((lead) => lead.document_id));
    const leadCountsByDocumentId = new Map<string, number>();
    for (const lead of leadsResult.data ?? []) {
      leadCountsByDocumentId.set(lead.document_id, (leadCountsByDocumentId.get(lead.document_id) ?? 0) + 1);
    }
    const pdfImportDocumentIds = new Set((pdfImportsResult.data ?? []).map((pdfImport) => pdfImport.document_id));
    const activeDocuments = documents.filter((document) => !document.deleted_at);
    if (activeDocuments.length) {
      return Response.json(
        {
          code: "COURSE_DOCUMENTS_MUST_BE_REMOVED",
          message: "연결된 콘텐츠 문서를 먼저 삭제해 주세요.",
          documents: activeDocuments.map((document) => ({
            id: document.id,
            title: document.title,
            status: document.status,
            updatedAt: document.updated_at,
            leadCount: leadCountsByDocumentId.get(document.id) ?? 0,
            href: `/services/instagram-management/${courseId}`,
          })),
        },
        { status: 409 },
      );
    }

    const deletedDocuments = documents.filter((document) => document.deleted_at);
    const protectedDeletedDocuments = deletedDocuments.filter((document) => leadDocumentIds.has(document.id) || pdfImportDocumentIds.has(document.id));
    if (protectedDeletedDocuments.length) {
      return Response.json(
        {
          code: "COURSE_DELETED_DOCUMENTS_MUST_BE_PURGED",
          message: "리드 또는 PDF 자료가 연결된 삭제 문서가 남아 있어 강의를 삭제할 수 없습니다.",
          documents: protectedDeletedDocuments.map((document) => ({
            id: document.id,
            title: document.title,
            hasLeads: leadDocumentIds.has(document.id),
            hasPdfImports: pdfImportDocumentIds.has(document.id),
          })),
        },
        { status: 409 },
      );
    }

    if (deletedDocuments.length) {
      const { error: documentDeleteError } = await admin
        .from("course_documents")
        .delete()
        .in("id", deletedDocuments.map((document) => document.id))
        .eq("workspace_id", membership.workspace_id);
      if (documentDeleteError) throw new Error(`삭제 문서 정리 실패: ${documentDeleteError.code}`);
    }

    const { error: deleteError } = await admin
      .from("courses")
      .delete()
      .eq("id", courseId)
      .eq("workspace_id", membership.workspace_id);
    if (deleteError) throw new Error(`강의 삭제 실패: ${deleteError.code}`);
    expirePublicSalesPage();

    if (course.banner_image_path) {
      await removeCourseBanner(admin, course.banner_image_path);
    }
    await removeCourseBanner(admin, streamImagePath(membership.workspace_id, courseId));

    await admin.from("audit_logs").insert({
      workspace_id: membership.workspace_id,
      actor_id: user.id,
      event_type: "course_operations.course_deleted",
      entity_type: "course",
      entity_id: courseId,
      metadata: { name: course.name },
    });
    invalidateCourseOperationsList();
    return Response.json({ message: "강의가 삭제되었습니다." });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
