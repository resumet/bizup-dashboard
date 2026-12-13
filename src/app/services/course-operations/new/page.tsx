import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { BackLink } from "@/components/layout/back-link";
import { CourseOperationsEditor } from "@/components/course-operations/course-editor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type {
  CourseOperationsDraft,
  LinkableMessageProject,
  LinkableRosterJob,
} from "@/lib/course-operations/types";
import { buildYoutubeChannelSuggestions } from "@/lib/course-operations/youtube-channels";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { createDefaultRequiredTasks } from "@/lib/course-operations/required-tasks";
import { defaultPaidOptions } from "@/lib/course-operations/pricing";
import { loadCourseScheduleDraft } from "@/lib/course-schedule-planner/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const EMPTY_DRAFT: CourseOperationsDraft = {
  name: "",
  instructorName: "",
  instructorNickname: "",
  cohort: "",
  freeWebinarAt: "",
  startsAt: "",
  earlyBirdEvent: "",
  first50Event: "",
  courseDifferentiation: "",
  landingPageLink: "",
  googleLandingPageLink: "",
  googleAdLink: "",
  googleAdShortLink: "",
  kakaoAdLink: "",
  kakaoAdShortLink: "",
  naverAdLink: "",
  naverAdShortLink: "",
  googleLandingPageQrLink: "",
  landingPageQrLink: "",
  basicPaymentPageLink: "",
  freeKakaoRoom1Link: "",
  freeKakaoRoom1ShortLink: "",
  freeKakaoRoom2Link: "",
  freeKakaoRoom2ShortLink: "",
  paidKakaoRoomLink: "",
  paidKakaoRoomEntryCode: "",
  paidKakaoRoom2Link: "",
  paidKakaoRoom2EntryCode: "",
  paidChatQuestionFormLink: "",
  paidChatQuestionResponsesLink: "",
  communicationRoomLink: "",
  communicationRoomShortLink: "",
  paymentLink: "",
  inquiryLink: "https://m.site.naver.com/281dJ",
  curriculumLink: "",
  preBlogLink1: "",
  preBlogLink2: "",
  freeGiftLink: "",
  freeGiftShortLink: "",
  paymentGuideShortLink: "",
  replayGuideShortLink: "",
  courseViewingLink: "",
  encoreZoomUrl: "",
  courseMaterialsLink: "",
  freeGiftFolderLink: "",
  courseCanvaLink: "",
  preQuestionFormLink: "",
  preQuestionResponsesLink: "",
  customLinks: [],
  options: defaultPaidOptions.map(({ name, listPrice, salePrice }) => ({
    name, listPrice: String(listPrice), salePrice: String(salePrice), groupChatLink: "", entryCode: "",
  })),
  youtubeAppearances: [],
  liveVideos: [],
  rosterJobIds: [],
  messageProjectIds: [],
  freeAddressBookId: "",
  requiredTasks: createDefaultRequiredTasks(),
};

type Props = {
  searchParams: Promise<{ draftId?: string }>;
};

export default async function NewCourseOperationsPage({ searchParams }: Props) {
  const { draftId = "" } = await searchParams;
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);

  const scheduleDraft = draftId
    ? await loadCourseScheduleDraft(membership.workspace_id, draftId)
    : null;
  if (draftId && !scheduleDraft) notFound();
  const initialDraft: CourseOperationsDraft = scheduleDraft
    ? {
        ...EMPTY_DRAFT,
        name: scheduleDraft.topic,
        instructorName: scheduleDraft.instructorName,
        freeWebinarAt: scheduleDraft.scheduledDate ?? "",
      }
    : EMPTY_DRAFT;

  const [jobsResult, projectsResult, youtubeChannelsResult] = await Promise.all([
    supabase
      .from("course_jobs")
      .select("id,name,default_course_name,valid_count,course_id,latest_version")
      .is("course_id", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("message_studio_projects")
      .select(
        "id,course_name,instructor_name,updated_at,course_id,message_studio_resources(position,generated_text)",
      )
      .is("course_id", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("youtube_analyzed_channels")
      .select("channel,alias,position")
      .order("position", { ascending: false })
      .limit(500),
  ]);
  const loadError =
    jobsResult.error?.message ||
    projectsResult.error?.message ||
    youtubeChannelsResult.error?.message;

  return (
    <main className="flex min-h-[calc(100dvh-var(--spacing)*29-1px)] flex-col lg:min-h-[calc(100dvh-var(--spacing)*16)]">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center px-5 lg:px-8">
          <Button variant="ghost" size="sm" asChild>
            <BackLink href={scheduleDraft ? "/services/course-schedule-planner" : "/services/course-operations"}>
              <ArrowLeft />뒤로가기
            </BackLink>
          </Button>
          <div className="mx-3 h-5 w-px bg-border" />
          <span className="font-semibold">
            {scheduleDraft ? "예비 강의를 정규 강의로 만들기" : "새 강의 만들기"}
          </span>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-[1900px] flex-1 flex-col px-5 py-8 lg:px-8">
        {scheduleDraft ? (
          <Alert className="mb-6 border-sky-300 bg-sky-50 text-sky-950">
            <AlertTitle>예비 강의 정보를 불러왔습니다</AlertTitle>
            <AlertDescription>
              정규 강의 생성이 완료되면 예비 강의 카드는 정리되고,
              저장된 메모가 있으면 새 강의의 강의 메모에 자동으로 추가됩니다.
            </AlertDescription>
          </Alert>
        ) : null}
        <CourseOperationsEditor
          initialDraft={initialDraft}
          sourceScheduleDraftId={scheduleDraft?.id}
          rosterJobs={(jobsResult.data ?? []) as LinkableRosterJob[]}
          messageProjects={(projectsResult.data ?? []) as LinkableMessageProject[]}
          addressBooks={[]}
          youtubeChannelSuggestions={buildYoutubeChannelSuggestions(
            youtubeChannelsResult.data ?? [],
          )}
          loadError={loadError}
        />
      </div>
    </main>
  );
}
