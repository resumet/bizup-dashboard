import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { BackLink } from "@/components/layout/back-link";
import { Suspense } from "react";
import { CourseCalendarSection } from "@/components/shared-calendar/course-calendar-section";
import { CourseOperationsEditor } from "@/components/course-operations/course-editor";
import { CourseReplayLink } from "@/components/replay-guide/course-link";
import { loadPaymentGuideLink } from "@/lib/post-sales/server";
import { loadCourseChatAudience } from "@/lib/ad-performance/chat-alert-server";
import { ChatAudienceNotice } from "@/components/ad-performance/chat-audience-notice";
import { PendingLinkLabel } from "@/components/navigation/pending-link-label";
import { Button } from "@/components/ui/button";
import { courseBannerUrl } from "@/lib/course-operations/banner";
import { formatCourseDetailSubtitle } from "@/lib/course-operations/course-detail-heading";
import { toCourseNote, type CourseNote } from "@/lib/course-operations/notes";
import type { CourseOperationsDraft } from "@/lib/course-operations/types";
import { normalizeRequiredTasks } from "@/lib/course-operations/required-tasks";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { linkedCourseNotes } from "@/lib/notes/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export default async function CourseOperationsDetailPage({ params, searchParams }: Props) {
  // eslint-disable-next-line react-hooks/purity -- Server request timing only; does not affect rendered content.
  const renderStartedAt = performance.now();
  const { courseId } = await params;
  const { tab } = await searchParams;
  if (tab === "webinar") redirect("/services/course-webinars");
  if (
    tab === "orders" ||
    tab === "paid-students" ||
    tab === "costs" ||
    tab === "settlement"
  ) {
    redirect(
      `/services/course-operations/students-settlements/${courseId}?tab=${tab}`,
    );
  }
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);

  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select(
      "id,name,instructor_name,instructor_nickname,cohort,banner_image_path,free_webinar_at,starts_at,landing_page_link,landing_page_qr_link,basic_payment_page_link,free_kakao_room_1_link,free_kakao_room_1_short_link,free_kakao_room_2_link,free_kakao_room_2_short_link,paid_kakao_room_link,paid_kakao_room_entry_code,paid_chat_question_form_link,paid_chat_question_responses_link,communication_room_link,payment_link,inquiry_link,curriculum_link,pre_blog_link_1,pre_blog_link_2,free_gift_link,free_gift_short_link,payment_guide_short_link,replay_guide_link,replay_guide_short_link,course_viewing_link,course_materials_link,free_gift_folder_link,course_canva_link,pre_question_form_link,pre_question_responses_link,custom_links,free_address_book_id,required_tasks,updated_at",
    )
    .eq("id", courseId)
    .maybeSingle();
  if (courseError) {
    throw new Error(
      courseError.code === "PGRST204"
        ? "강의 운영 DB 마이그레이션을 먼저 적용해 주세요."
        : `강의 조회 실패: ${courseError.code}`,
    );
  }
  if (!course) notFound();
  const [
    chatAudience,
    linkedJobsResult,
    linkedProjectsResult,
    notesResult,
    linkedNotes,
    paymentGuideLink,
  ] =
    await Promise.all([
      loadCourseChatAudience(membership.workspace_id, courseId),
      supabase
        .from("course_jobs")
        .select("id")
        .eq("is_order_roster", false)
        .eq("course_id", courseId),
      supabase
        .from("message_studio_projects")
        .select("id")
        .eq("course_id", courseId)
        .limit(1),
      supabase
        .from("course_notes")
        .select("id,content,created_by,author_email,created_at,updated_at")
        .eq("course_id", courseId)
        .order("created_at", { ascending: false }),
      linkedCourseNotes(membership.workspace_id, courseId).then((items) => ({ items, error: "" }))
        .catch(() => ({ items: [], error: "연결된 메모를 불러오지 못했습니다." })),
      loadPaymentGuideLink(courseId, membership.workspace_id),
    ]);

  const loadError =
    linkedJobsResult.error?.message ||
    linkedProjectsResult.error?.message;
  const notes: CourseNote[] = (notesResult.data ?? []).map(toCourseNote);
  const notesLoadError = notesResult.error
    ? notesResult.error.code === "PGRST205" || notesResult.error.code === "42P01"
      ? "강의 메모 DB 마이그레이션을 먼저 적용해 주세요."
      : notesResult.error.message
    : undefined;
  const draft: CourseOperationsDraft = {
    name: course.name,
    instructorName: course.instructor_name,
    instructorNickname: course.instructor_nickname,
    cohort: course.cohort ?? "",
    freeWebinarAt: course.free_webinar_at,
    startsAt: course.starts_at,
    earlyBirdEvent: "",
    first50Event: "",
    courseDifferentiation: "",
    landingPageLink: course.landing_page_link,
    landingPageQrLink: course.landing_page_qr_link,
    basicPaymentPageLink: course.basic_payment_page_link,
    freeKakaoRoom1Link: course.free_kakao_room_1_link,
    freeKakaoRoom1ShortLink: course.free_kakao_room_1_short_link,
    freeKakaoRoom2Link: course.free_kakao_room_2_link,
    freeKakaoRoom2ShortLink: course.free_kakao_room_2_short_link,
    paidKakaoRoomLink: course.paid_kakao_room_link,
    paidKakaoRoomEntryCode: course.paid_kakao_room_entry_code,
    paidChatQuestionFormLink: course.paid_chat_question_form_link,
    paidChatQuestionResponsesLink: course.paid_chat_question_responses_link,
    communicationRoomLink: course.communication_room_link,
    paymentLink: course.payment_link,
    inquiryLink: course.inquiry_link,
    curriculumLink: course.curriculum_link,
    preBlogLink1: course.pre_blog_link_1 ?? "",
    preBlogLink2: course.pre_blog_link_2 ?? "",
    freeGiftLink: course.free_gift_link,
    freeGiftShortLink: course.free_gift_short_link,
    paymentGuideShortLink: course.payment_guide_short_link,
    replayGuideShortLink: course.replay_guide_short_link,
    courseViewingLink: course.course_viewing_link,
    courseMaterialsLink: course.course_materials_link,
    freeGiftFolderLink: course.free_gift_folder_link,
    courseCanvaLink: course.course_canva_link,
    preQuestionFormLink: course.pre_question_form_link,
    preQuestionResponsesLink: course.pre_question_responses_link,
    customLinks: Array.isArray(course.custom_links)
      ? course.custom_links.flatMap((item) => {
          if (typeof item !== "object" || item === null) return [];
          const link = item as Record<string, unknown>;
          return typeof link.name === "string" && typeof link.url === "string"
            ? [{ name: link.name, url: link.url }]
            : [];
        })
      : [],
    options: [],
    youtubeAppearances: [],
    liveVideos: [],
    rosterJobIds: (linkedJobsResult.data ?? []).map((job) => job.id),
    messageProjectIds: (linkedProjectsResult.data ?? []).map(
      (project) => project.id,
    ),
    freeAddressBookId: course.free_address_book_id ?? "",
    requiredTasks: normalizeRequiredTasks(course.required_tasks),
  };

  console.info(
    JSON.stringify({
      event: "course_detail_render",
      courseId,
      // eslint-disable-next-line react-hooks/purity -- Server request timing only; does not affect rendered content.
      durationMs: Math.round(performance.now() - renderStartedAt),
      initialQueries: 5,
    }),
  );

  return (
    <main className="min-h-screen">
      <CourseOperationsEditor
          courseId={courseId}
          detailLayout={{
            heading: <>
              <Button variant="ghost" size="sm" asChild>
                <BackLink href="/services/course-operations">
                  <PendingLinkLabel
                    idle={
                      <>
                        <ArrowLeft />뒤로가기
                      </>
                    }
                    pending="이동 중"
                  />
                </BackLink>
              </Button>
              <div className="mx-3 h-5 w-px bg-border" />
              <div className="min-w-0 space-y-1">
                <h1 className="text-lg font-semibold">{course.name}</h1>
                <p className="text-sm text-muted-foreground">
                  {formatCourseDetailSubtitle({
                    cohort: course.cohort,
                    instructorName: course.instructor_name,
                    webinarAt: course.free_webinar_at,
                  })}
                </p>
              </div>
            </>,
            notice: <ChatAudienceNotice message={chatAudience[courseId]?.alert} />,
          }}
          initialDraft={draft}
          paymentGuideLink={paymentGuideLink}
          replayGuideLink={<CourseReplayLink courseId={courseId} workspaceId={membership.workspace_id} original={course.replay_guide_link} />}
          initialBannerUrl={
            course.banner_image_path
              ? courseBannerUrl(courseId, course.updated_at)
              : ""
          }
          deferDetailSections
          currentUserId={user.id}
          currentUserEmail={user.email ?? "이메일 정보 없음"}
          initialNotes={notes}
          linkedNotes={linkedNotes.items}
          notesLoadError={[notesLoadError, linkedNotes.error].filter(Boolean).join(" ")}
          loadError={loadError}
        />
      <div className="mx-auto max-w-[1900px] px-5 pb-8 lg:px-8">
        <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">공용캘린더 일정을 불러오는 중…</p>}>
          <CourseCalendarSection supabase={supabase} workspaceId={membership.workspace_id} courseId={courseId} />
        </Suspense>
      </div>
    </main>
  );
}
