import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";

import { PaidRosterSummaryCards } from "@/components/jobs/paid-roster-summary-cards";
import { CardContent } from "@/components/ui/card";
import { CourseSummaryCard } from "@/components/course-operations/course-summary-card";
import { loadFreeStudents, loadLandingApplications } from "@/lib/free-students/server";
import { combineApplicants } from "@/lib/free-students/landing-roster";
import { courseApplicantCounts } from "@/lib/free-students/summary";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadJobEnrollmentRows } from "@/lib/jobs/server";
import { summarizePaidRoster } from "@/lib/jobs/paid-roster-summary";
import { BackLink } from "@/components/layout/back-link";
import { CourseOperationsEditor } from "@/components/course-operations/course-editor";
import { CourseReplayLink, loadCourseReplayGuide, publishedReplayGuideUrl } from "@/components/replay-guide/course-link";
import { publishedAdUrls } from "@/lib/course-ad-landings/server";
import { loadPaymentGuideLink } from "@/lib/post-sales/server";
import { loadCourseChatAudience } from "@/lib/ad-performance/chat-alert-server";
import { ChatAudienceNotice } from "@/components/ad-performance/chat-audience-notice";
import { PendingLinkLabel } from "@/components/navigation/pending-link-label";
import { Button } from "@/components/ui/button";
import { COURSE_BANNER_BUCKET, courseBannerUrl } from "@/lib/course-operations/banner";
import { formatCourseDetailSubtitle } from "@/lib/course-operations/course-detail-heading";
import { getWebinarDayDifference } from "@/lib/course-operations/webinar-proximity";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import type { CourseOperationsDraft } from "@/lib/course-operations/types";
import { normalizeRequiredTasks } from "@/lib/course-operations/required-tasks";
import {
  configuredCourseOperationsWorkspaceId,
  requireCourseOperationsMembership,
} from "@/lib/course-operations/server";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createClient } from "@/lib/supabase/server";
import { paidPeriod } from "@/lib/course-operations/paid-period";
import { CoursePayoutStatus } from "@/components/course-operations/course-payout-status";
import { instructorAmount } from "@/lib/course-settlements/monthly-flow-server";

async function InstructorFee({courseId,workspaceId}:{courseId:string;workspaceId:string}) {
  try {
    const { data, error } = await createAdminClient().from("course_settlement_projects")
      .select("status,instructor_payout_amount").eq("workspace_id",workspaceId).eq("course_id",courseId).maybeSingle();
    if(error) throw error;
    const {amount,confirmed}=await instructorAmount(workspaceId,courseId,data);
    if(amount==null) return <span>미산정</span>;
    return <span>{confirmed?"확정":"예상"} <strong className="text-lg tabular-nums">{amount.toLocaleString("ko-KR")}원</strong></span>;
  } catch {return <span role="alert">금액 조회 실패</span>;}
}

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

async function FreeApplicantSummary({ courseId }: { courseId: string }) {
  const admin = createAdminClient();
  const result = await Promise.all([loadFreeStudents(admin, courseId), loadLandingApplications(admin, courseId)]).catch(() => null);
  if (!result) {
    return <p role="alert" className="text-sm text-destructive">무료강의 신청자 수를 불러오지 못했습니다.</p>;
  }
  const { all } = combineApplicants(result[0]?.rows ?? [], result[1], "");
  const { paid, organic, topChannels } = courseApplicantCounts(all);
  const cards = [
    { title: "메타/구글 신청자", total: paid.메타 + paid.구글, channels: Object.entries(paid) },
    { title: "오가닉 신청자", total: organic, channels: topChannels },
  ];
  return (
    <section aria-label="무료강의 신청자 요약" className="grid gap-3 @sm:grid-cols-2">
      <div className="col-span-full">
        <CourseSummaryCard title="전체 무료강의 신청자" courseId={courseId} target="free-students">
          <CardContent className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">전체 무료강의 신청자</span>
            <span className="text-primary"><strong className="text-3xl tabular-nums">{all.length.toLocaleString("ko-KR")}</strong> 명</span>
          </CardContent>
        </CourseSummaryCard>
      </div>
      {cards.map(({ title, total, channels }) => (
        <CourseSummaryCard key={title} title={title} courseId={courseId} target="ads">
          <CardContent>
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {total.toLocaleString("ko-KR")}
              <span className="ml-1 text-sm font-normal text-muted-foreground">명</span>
            </p>
            <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {channels.map(([name, count]) => (
                <div key={name} className="flex min-w-0 items-baseline gap-1">
                  <dt className="truncate text-muted-foreground" title={name}>{name}</dt>
                  <dd className="shrink-0 font-medium tabular-nums">{count.toLocaleString("ko-KR")}명</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </CourseSummaryCard>
      ))}
    </section>
  );
}

async function CoursePaymentSummary({ supabase, courseId }: { supabase: ServerSupabaseClient; courseId: string }) {
  const { data: job, error } = await supabase.from("course_jobs").select("id,latest_version")
    .eq("course_id", courseId).eq("is_order_roster", true).maybeSingle();
  const rows = job ? await loadJobEnrollmentRows(supabase, job.id, job.latest_version, true).catch(() => null) : [];
  if (error || !rows) {
    return <p role="alert" className="text-sm text-destructive">유료수강생 결제 요약을 불러오지 못했습니다. 새로고침해 주세요.</p>;
  }
  return <PaidRosterSummaryCards summary={summarizePaidRoster(rows)} courseId={courseId} />;
}

const COURSE_DETAIL_COLUMNS =
  "id,name,instructor_name,instructor_nickname,cohort,banner_image_path,free_webinar_at,starts_at,landing_page_link,landing_page_qr_link,google_landing_page_link,google_landing_page_qr_link,google_ad_short_link,kakao_ad_short_link,naver_ad_short_link,basic_payment_page_link,free_kakao_room_1_link,free_kakao_room_1_short_link,free_kakao_room_2_link,free_kakao_room_2_short_link,paid_kakao_room_link,paid_kakao_room_entry_code,paid_kakao_room_2_link,paid_kakao_room_2_entry_code,paid_chat_question_form_link,paid_chat_question_responses_link,communication_room_link,communication_room_short_link,payment_link,inquiry_link,curriculum_link,pre_blog_link_1,pre_blog_link_2,free_gift_link,free_gift_short_link,payment_guide_short_link,replay_guide_link,replay_guide_short_link,course_viewing_link,encore_zoom_url,course_materials_link,free_gift_folder_link,course_canva_link,pre_question_form_link,pre_question_responses_link,custom_links,free_address_book_id,required_tasks,updated_at";

async function ChatNotice({ workspaceId, courseId }: { workspaceId: string; courseId: string }) {
  const audience = await loadCourseChatAudience(workspaceId, courseId).catch(() => null);
  if (!audience) return <p role="alert" className="text-sm text-destructive">톡방 유입 현황을 불러오지 못했습니다.</p>;
  return <ChatAudienceNotice message={audience[courseId]?.alert} />;
}

function requestTimer(timings: Record<string, number>) {
  return async function timed<T>(name: string, task: Promise<T>) {
    const start = performance.now();
    try { return await task; }
    finally { timings[name] = Math.round(performance.now() - start); }
  };
}

// Share the RLS-scoped read with metadata only within this render request.
async function queryCourse(courseId: string) {
  const db = await createClient();
  return db.from("courses").select(`${COURSE_DETAIL_COLUMNS},workspace_id,paid_course_sessions,instructor_settled,instructor_paid_month,nova_settled` as const).eq("id", courseId).maybeSingle();
}
const readCourse = cache(queryCourse);

async function loadCourseData(supabase: ServerSupabaseClient, courseId: string, retry = false) {
  const [courseResult, linkedJobsResult, linkedProjectsResult] =
    await Promise.all([
      retry ? queryCourse(courseId) : readCourse(courseId),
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
    ]);
  return { courseResult, linkedJobsResult, linkedProjectsResult };
}

type Props = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { courseId } = await params;
  const supabase = await createClient();
  const { data: course } = await readCourse(courseId);
  if (!course) return {};

  const description = [
    toKoreaDate(course.free_webinar_at ?? "") || "웨비나 미정",
    course.name,
    course.instructor_name,
    `(${formatDashboardCohort(course.cohort)})`,
  ].filter(Boolean).join(" - ");
  const image = course.banner_image_path
    ? (await supabase.storage.from(COURSE_BANNER_BUCKET).createSignedUrl(course.banner_image_path, 3600)).data?.signedUrl
    : undefined;
  return {
    description,
    openGraph: { title: course.name, description, images: image ? [image] : [] },
  };
}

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
    tab === "preliminary" ||
    tab === "settlement"
  ) {
    redirect(
      `/services/course-operations/students-settlements/${courseId}?tab=${tab}`,
    );
  }
  // getCurrentUser is shared with the services layout (one Auth round trip).
  const timings: Record<string, number> = {};
  const timed = requestTimer(timings);
  const auth = timed("auth", getCurrentUser()).then(user => {
    if (!user) redirect("/login");
    return user;
  });
  const supabase = await createClient();
  const courseData = timed("course", loadCourseData(supabase, courseId));

  // Run every initial query in one round: RLS-scoped course data does not
  // need the membership row, and workspace-scoped admin reads start right
  // away with the configured shared workspace. Their results are used only
  // after membership succeeds; the Promise.all below rejects otherwise.
  const loadWorkspaceData = (workspaceId: string) =>
    Promise.all([
      timed("paymentGuide", loadPaymentGuideLink(courseId, workspaceId)),
      timed("ads", publishedAdUrls(courseId, workspaceId)),
      timed("replay", loadCourseReplayGuide(courseId, workspaceId)),
    ]);
  const configuredWorkspaceId = configuredCourseOperationsWorkspaceId();
  const membershipPromise = auth.then(user => timed("membership", requireCourseOperationsMembership(user.id)));
  const workspaceDataPromise = configuredWorkspaceId
    ? Promise.all([
        membershipPromise,
        auth.then(() => loadWorkspaceData(configuredWorkspaceId)),
      ]).then(([membership, data]) =>
        membership.workspace_id === configuredWorkspaceId
          ? data
          : loadWorkspaceData(membership.workspace_id),
      )
    : membershipPromise.then((membership) =>
        loadWorkspaceData(membership.workspace_id),
      );
  const [user, membership, workspaceData, initialCourseData] = await Promise.all([
    auth,
    membershipPromise,
    workspaceDataPromise,
    courseData,
  ]);
  const [paymentGuideLink, adUrls, replayGuide] = workspaceData;
  // A first visit can auto-create the membership concurrently, so RLS may
  // not have matched yet; retry once now that membership exists.
  const { courseResult, linkedJobsResult, linkedProjectsResult } =
    initialCourseData.courseResult.data || initialCourseData.courseResult.error
      ? initialCourseData
      : await timed("retry", loadCourseData(supabase, courseId, true));

  const { data: course, error: courseError } = courseResult;
  if (courseError) {
    throw new Error(
      courseError.code === "PGRST204"
        ? "강의 운영 DB 마이그레이션을 먼저 적용해 주세요."
        : `강의 조회 실패: ${courseError.code}`,
    );
  }
  if (!course || course.workspace_id !== membership.workspace_id) notFound();

  const isTodayWebinar = getWebinarDayDifference(
    course.free_webinar_at ?? "",
    toKoreaDate(new Date().toISOString()),
  ) === 0;
  const todayWebinarNotice = isTodayWebinar ? (
    <Link
      href={`/services/course-operations/${encodeURIComponent(courseId)}/webinar-brief`}
      className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-blue-200 bg-blue-50 px-5 py-4 text-blue-950 hover:border-blue-400"
    >
      <strong>오늘 진행되는 웨비나 정보 보기</strong>
      <span className="text-sm">{[course.instructor_name, course.name, formatDashboardCohort(course.cohort)].filter(Boolean).join(" · ")}</span>
      <ArrowRight className="ml-auto size-4" aria-hidden="true" />
    </Link>
  ) : null;

  const loadError =
    linkedJobsResult.error?.message ||
    linkedProjectsResult.error?.message;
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
    googleLandingPageLink: course.google_landing_page_link ?? "",
    googleAdLink: adUrls.google,
    googleAdShortLink: course.google_ad_short_link ?? "",
    kakaoAdLink: adUrls.kakao,
    kakaoAdShortLink: course.kakao_ad_short_link ?? "",
    naverAdLink: adUrls.naver,
    naverAdShortLink: course.naver_ad_short_link ?? "",
    googleLandingPageQrLink: course.google_landing_page_qr_link ?? "",
    landingPageQrLink: course.landing_page_qr_link,
    basicPaymentPageLink: course.basic_payment_page_link,
    freeKakaoRoom1Link: course.free_kakao_room_1_link,
    freeKakaoRoom1ShortLink: course.free_kakao_room_1_short_link,
    freeKakaoRoom2Link: course.free_kakao_room_2_link,
    freeKakaoRoom2ShortLink: course.free_kakao_room_2_short_link,
    paidKakaoRoomLink: course.paid_kakao_room_link,
    paidKakaoRoomEntryCode: course.paid_kakao_room_entry_code,
    paidKakaoRoom2Link: course.paid_kakao_room_2_link,
    paidKakaoRoom2EntryCode: course.paid_kakao_room_2_entry_code,
    paidChatQuestionFormLink: course.paid_chat_question_form_link,
    paidChatQuestionResponsesLink: course.paid_chat_question_responses_link,
    communicationRoomLink: course.communication_room_link,
    communicationRoomShortLink: course.communication_room_short_link ?? "",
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
    encoreZoomUrl: course.encore_zoom_url,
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
      timings,
    }),
  );

  return (
    <main className="flex min-h-[calc(100dvh-var(--spacing)*29-1px)] flex-col lg:min-h-[calc(100dvh-var(--spacing)*16)]">
      <CourseOperationsEditor
          key={courseId}
          courseId={courseId}
          curriculumPeriod={paidPeriod(course.paid_course_sessions,course.starts_at)}
          paymentStatus={<CoursePayoutStatus courseId={courseId} settled={course.instructor_settled} paidMonth={course.instructor_paid_month?.slice(0,7) ?? ""} nova={course.nova_settled}>
            <Suspense fallback={<span>금액 조회 중</span>}>
              <InstructorFee courseId={courseId} workspaceId={membership.workspace_id} />
            </Suspense>
          </CoursePayoutStatus>}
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
            paidRosterSummary: (<>
              <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">무료강의 신청자 수를 불러오는 중입니다.</p>}>
                <FreeApplicantSummary courseId={course.id} />
              </Suspense>
              <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">유료수강생 결제 요약을 불러오는 중입니다.</p>}>
                <CoursePaymentSummary supabase={supabase} courseId={courseId} />
              </Suspense>
            </>),
            notice: <>{todayWebinarNotice}<Suspense fallback={null}>
              <ChatNotice workspaceId={membership.workspace_id} courseId={courseId} />
            </Suspense></>,
          }}
          initialDraft={draft}
          paymentGuideLink={paymentGuideLink}
          replayGuideLink={<CourseReplayLink courseId={courseId} original={course.replay_guide_link} guide={replayGuide} />}
          replayGuidePublicUrl={publishedReplayGuideUrl(course.replay_guide_link, replayGuide)}
          initialBannerUrl={
            course.banner_image_path
              ? courseBannerUrl(courseId, course.updated_at)
              : ""
          }
          deferDetailSections
          currentUserId={user.id}
          currentUserEmail={user.email ?? "이메일 정보 없음"}
          loadError={loadError}
        />
    </main>
  );
}
