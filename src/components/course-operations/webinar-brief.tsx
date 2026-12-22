import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";
import { LinkActions } from "@/components/course-operations/link-actions";
import { LinkCopyDialog } from "@/components/course-operations/link-copy-dialog";
import { loadPaymentGuideLink } from "@/lib/post-sales/server";
import { courseDetailPath, getCourseNavigationItems } from "@/lib/course-operations/course-menu";
import { openableQuickLink } from "@/lib/course-operations/quick-links";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDashboardWebinarDate } from "@/lib/dashboard/course-metadata";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_WEBINAR_COMMAND_DECK_URL } from "@/lib/webinar-information/model";

const LECTURE_PC_SHARE_URL = "http://docs.google.com/presentation/d/1LMz6rF0DXrg5ZyuB1Mh5nZjO5cRuPZRhqD4QIK5OF6g/edit";

function Address({ label, value }: { label: string; value: unknown }) {
  const href = openableQuickLink(value);
  const tail = href.slice(-12);
  const prefix = href.slice(0, href.length - tail.length);
  return (
    <div className="grid min-h-14 items-center gap-x-4 gap-y-1 border-t py-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <dt title={label} className="min-w-0 truncate font-medium">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2">{href
        ? <>
          <span title={href} className="mr-auto flex min-w-0 max-w-[48ch] whitespace-nowrap font-mono text-xs">
            <span className="sr-only">{href}</span>
            <span aria-hidden="true" className="min-w-0 truncate">{prefix}</span>
            <span aria-hidden="true" className="shrink-0">{tail}</span>
          </span>
          <LinkActions label={label} value={href} action="copy" />
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} 바로가기`}>바로가기<ArrowRight /></a>
          </Button>
        </>
        : <span className="text-muted-foreground">미등록</span>}</dd>
    </div>
  );
}

const columns = "id,workspace_id,name,instructor_name,free_webinar_at,webinar_command_deck_url,webinar_youtube_live_url,webinar_banner_storage_url,webinar_opening_video_url,webinar_youtube_title,webinar_youtube_description,course_canva_link,curriculumLink:curriculum_link,landingPageLink:landing_page_link,landingPageQrLink:landing_page_qr_link,basicPaymentPageLink:basic_payment_page_link,paymentLink:payment_link,inquiry_link,free_kakao_room_1_short_link,free_gift_short_link,free_gift_link,payment_guide_short_link,custom_links,pre_question_form_link,pre_question_responses_link,free_gift_folder_link,communication_room_link";

type Access = { token: string } | { courseId: string; workspaceId: string };

export async function WebinarBrief({ access, controls }: { access: Access; controls?: ReactNode }) {
  const dataClient = "token" in access ? createAdminClient() : await createClient();
  const result = "token" in access
    ? await dataClient.from("courses").select(`${columns},webinar_brief_shares!inner()`)
      .eq("webinar_brief_shares.token", access.token).eq("webinar_brief_shares.enabled", true).maybeSingle()
    : await dataClient.from("courses").select(columns)
      .eq("id", access.courseId).eq("workspace_id", access.workspaceId).maybeSingle();
  if (result.error) throw new Error(`통합 진행정보 조회 실패: ${result.error.code}`);
  const course = result.data;
  if (!course) notFound();
  const courseId = course.id;
  const viewerDay = toKoreaDate(course.free_webinar_at);
  const [paymentGuide, appearancesResult, liveVideosResult, viewerResult, survey] = await Promise.all([
    loadPaymentGuideLink(courseId, course.workspace_id),
    dataClient.from("course_youtube_appearances").select("channel_name,video_url,upload_date")
      .eq("course_id", courseId).neq("video_url", "").order("sort_order").order("created_at"),
    dataClient.from("course_live_videos").select("name,video_url,note")
      .eq("course_id", courseId).order("sort_order").order("created_at"),
    viewerDay
      ? dataClient.from("webinar_viewer_recordings")
        .select("webinar_viewer_samples(scheduled_at,measured_at,viewers,status)")
        .eq("course_id", courseId).eq("webinar_day", viewerDay).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    course.pre_question_form_link?.includes("/survey/")
      ? createAdminClient().from("course_chat_surveys").select("token,form_short_url,answers_short_url")
        .eq("course_id", courseId).maybeSingle()
      : null,
  ]);
  if (appearancesResult.error) throw new Error(`유튜브 출연 영상 조회 실패: ${appearancesResult.error.code}`);
  if (liveVideosResult.error) throw new Error(`기존 라이브 영상 조회 실패: ${liveVideosResult.error.code}`);
  const viewerSamples = ((viewerResult.data?.webinar_viewer_samples ?? []) as Array<{ scheduled_at: string; measured_at: string; viewers: number | null; status: string }>).filter((sample) => sample.viewers !== null).sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
  const viewerTimeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const openingVideos = [
    ...(appearancesResult.data ?? []).map((video) => ({ name: video.channel_name || "유튜브 출연 영상", videoUrl: video.video_url, note: video.upload_date ?? "" })),
    ...(liveVideosResult.data ?? []).map((video) => ({ name: video.name || "기존 라이브 영상", videoUrl: video.video_url, note: video.note ?? "" })),
  ].filter((video, index, videos) => video.videoUrl.trim() && videos.findIndex((candidate) => candidate.videoUrl === video.videoUrl) === index);
  if (course.webinar_opening_video_url?.trim() && !openingVideos.some((video) => video.videoUrl === course.webinar_opening_video_url)) {
    openingVideos.unshift({ name: "선택된 초반 영상", videoUrl: course.webinar_opening_video_url, note: "" });
  }
  const webinarDate = formatDashboardWebinarDate(course.free_webinar_at);
  const webinarTime = webinarDate === "—" ? "시간 미정" : new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(course.free_webinar_at));
  const paymentGuideUrl = paymentGuide.enabled ? paymentGuide.url : "";
  const paymentUrl = course.paymentLink || course.basicPaymentPageLink || "";
  const curriculum = { label: "커리큘럼", value: paymentUrl };
  const coreLinks = [
    { label: "결제하기", value: paymentUrl },
    curriculum,
    { label: "문의하기", value: course.inquiry_link },
    { label: "특강참여 선물받기", value: course.free_gift_short_link?.trim() || course.free_gift_link },
  ];
  const requiredLinks = [
    { label: "무료단톡방-유튜브 라이브 링크", value: course.free_kakao_room_1_short_link },
    { label: "유튜브 라이브 원본 주소", value: course.webinar_youtube_live_url },
    ...(course.communication_room_link?.trim() ? [{ label: "소통방", value: course.communication_room_link }] : []),
    // 저장된 짧은 주소를 항상 우선 사용하고, 없을 때만 원본 주소를 사용합니다.
    { label: "결제안내 페이지", value: course.payment_guide_short_link?.trim() || paymentGuideUrl },
    { label: "무료선물 폴더", value: course.free_gift_folder_link },
    { label: "배너 저장소", value: course.webinar_banner_storage_url },
  ];
  const connectedSurvey = survey?.data && course.pre_question_form_link?.endsWith("/survey/" + survey.data.token) ? survey.data : null;
  const additionalLinks = [
    { label: "사전질문지", value: connectedSurvey?.form_short_url || course.pre_question_form_link },
    { label: "응답지 주소", value: (course.pre_question_responses_link?.endsWith(`/${courseId}/chat-room-info/responses`) && connectedSurvey?.answers_short_url) || course.pre_question_responses_link },
  ];
  const pages = getCourseNavigationItems(courseId).filter(item =>
    item.kind === "webinar-messages" || item.kind === "webinar" || item.kind === "ads");
  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl space-y-5 px-3 py-6 sm:px-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-full flex-auto">
          <h1 className="text-2xl font-semibold">통합 진행정보</h1>
          <div className="mt-1 flex min-w-0 items-center gap-1.5 whitespace-nowrap text-sm text-muted-foreground">
            <span className="max-w-[25%] truncate" title={course.instructor_name}>{course.instructor_name || "강사 미정"}</span>
            <span>|</span>{"courseId" in access
              ? <Link className="min-w-0 truncate underline underline-offset-4" href={courseDetailPath(courseId)} title={course.name}>{course.name}</Link>
              : <span className="min-w-0 truncate" title={course.name}>{course.name}</span>}
            <span>|</span><span>{webinarDate === "—" ? "일정 미정" : webinarDate}</span>
            <span>|</span><span>{webinarTime}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkCopyDialog showLabel paymentQr={paymentUrl} inquiryQr={course.inquiry_link || ""} curriculumLink={curriculum.value} curriculumLabel={curriculum.label}
            freeGiftLink={course.free_gift_link || ""} freeGiftShortLink={course.free_gift_short_link || ""}
            paymentGuideLink={paymentGuideUrl} paymentGuideShortLink={course.payment_guide_short_link || ""} />
          {controls}
        </div>
      </header>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">핵심 링크</h2>
        <dl className="text-sm">{coreLinks.map(({ label, value }) =>
          <Address key={label} label={label} value={value} />)}</dl>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">필수 링크</h2>
        <dl className="text-sm">{requiredLinks.map(({ label, value }) =>
          <Address key={label} label={label} value={value} />)}</dl>
        <details className="mt-2 rounded-lg border px-3">
          <summary className="cursor-pointer py-2 text-sm font-medium">더보기</summary>
          <dl className="text-sm">{additionalLinks.map(({ label, value }) =>
            <Address key={label} label={label} value={value} />)}</dl>
        </details>
        {paymentGuide.failed && !course.payment_guide_short_link && <p role="alert" className="text-sm text-destructive">결제안내 페이지를 조회하지 못했습니다. 새로고침해 주세요.</p>}
      </section>
      <details className="rounded-xl border bg-card p-5">
        <summary className="cursor-pointer text-lg font-semibold">웨비나 정보</summary>
        <div className="mt-3">
        <dl className="text-sm">
          <div className="grid min-h-14 items-center gap-x-4 gap-y-1 border-t py-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
            <dt className="font-medium">유튜브 제목</dt>
            <dd className="flex min-w-0 items-start gap-2"><span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{course.webinar_youtube_title?.trim() || "미등록"}</span><LinkActions label="유튜브 제목" value={course.webinar_youtube_title?.trim() || ""} action="copy" /></dd>
          </div>
          <div className="grid min-h-14 items-start gap-x-4 gap-y-1 border-t py-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
            <dt className="font-medium">유튜브 설명</dt>
            <dd className="flex min-w-0 items-start gap-2"><span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{course.webinar_youtube_description?.trim() || "미등록"}</span><LinkActions label="유튜브 설명" value={course.webinar_youtube_description?.trim() || ""} action="copy" /></dd>
          </div>
          <Address label="교안 링크" value={course.course_canva_link} />
          <Address label="웨비나 배너 저장소" value={course.webinar_banner_storage_url} />
          <Address label="유튜브 라이브 링크" value={course.webinar_youtube_live_url} />
        </dl>
        <h3 className="mt-5 mb-2 text-sm font-semibold">초반 틀어줄 유튜브 영상 링크</h3>
        {openingVideos.length ? (
          <dl className="text-sm">
            {openingVideos.map((video) => (
              <div key={video.videoUrl}>
                <Address label={video.name || "유튜브 영상"} value={video.videoUrl} />
                {video.note.trim() && <p className="ml-[12rem] -mt-1 pb-2 text-xs text-muted-foreground sm:ml-[13rem]">{video.note}</p>}
              </div>
            ))}
          </dl>
        ) : <p className="border-t pt-3 text-sm text-muted-foreground">등록된 영상이 없습니다.</p>}
        </div>
      </details>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">웨비나 운영</h2>
        <dl className="text-sm">
          <Address label="지령창" value={course.webinar_command_deck_url || DEFAULT_WEBINAR_COMMAND_DECK_URL} />
          <Address label="강의PC공유" value={LECTURE_PC_SHARE_URL} />
          <Address label="플친 응대" value="https://business.kakao.com/space/10203636/channel/_xomzxgn/chats?t_src=business_partnercenter&t_ch=lnb&t_obj=%EB%82%B4%EC%B1%84%ED%8C%85_%ED%81%B4%EB%A6%AD" />
        </dl>
        <nav className="mt-2 grid gap-2 lg:grid-cols-3" aria-label="강의 운영 페이지">
          {pages.map(page => <div key={page.kind} className="flex items-center gap-2 rounded-lg border p-2">
            <span title={page.label} className="mr-auto min-w-0 truncate text-sm font-medium">{page.label}</span>
            <LinkActions label={page.label} localPath={page.href} action="copy" />
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href={page.href} aria-label={`${page.label} 바로가기`}>바로가기<ArrowRight /></Link>
            </Button>
          </div>)}
        </nav>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">강의 페이지</h2>
        <dl className="text-sm">
          <Address label="무료강의" value={course.landingPageLink || course.landingPageQrLink} />
          <Address label="유료강의" value={course.basicPaymentPageLink || course.paymentLink} />
        </dl>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">시간대별 유튜브 동시 시청자 수</h2>
        {viewerSamples.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead><tr className="border-b text-left text-muted-foreground"><th className="px-2 py-2 font-medium">시간</th><th className="px-2 py-2 text-right font-medium">동시 시청자</th></tr></thead>
              <tbody>{viewerSamples.map((sample) => <tr key={sample.scheduled_at} className="border-b last:border-0"><th className="px-2 py-2 text-left font-medium">{viewerTimeFormat.format(new Date(sample.scheduled_at))}</th><td className="px-2 py-2 text-right tabular-nums">{sample.viewers?.toLocaleString("ko-KR")}명</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="border-t pt-3 text-sm text-muted-foreground">기록된 동시 시청자 수가 없습니다.</p>}
      </section>
    </main>
  );
}
