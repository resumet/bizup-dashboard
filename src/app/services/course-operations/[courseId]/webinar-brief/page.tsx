import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CourseExtraMenu } from "@/components/course-operations/course-extra-menu";
import { LinkActions } from "@/components/course-operations/link-actions";
import { LinkCopyDialog } from "@/components/course-operations/link-copy-dialog";
import { loadPaymentGuideLink } from "@/lib/post-sales/server";
import { courseDetailPath, getCourseNavigationItems } from "@/lib/course-operations/course-menu";
import { courseTeachingLink, openableQuickLink } from "@/lib/course-operations/quick-links";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_WEBINAR_COMMAND_DECK_URL } from "@/lib/webinar-information/model";

function Address({ label, value }: { label: string; value: unknown }) {
  const href = openableQuickLink(value);
  const tail = href.slice(-12);
  const prefix = href.slice(0, href.length - tail.length);
  return (
    <div className="grid min-h-14 items-center gap-x-4 gap-y-1 border-t py-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <dt className="font-medium">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2">{href
        ? <>
          <span title={href} className="mr-auto flex min-w-0 max-w-[70ch] font-mono text-xs">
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

export default async function WebinarBriefPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  const [{ data: course, error }, paymentGuide] = await Promise.all([
    supabase.from("courses")
      .select("name,instructor_name,cohort,webinar_command_deck_url,landingPageLink:landing_page_link,landingPageQrLink:landing_page_qr_link,basicPaymentPageLink:basic_payment_page_link,paymentLink:payment_link,inquiry_link,free_kakao_room_1_short_link,free_gift_short_link,free_gift_link,payment_guide_short_link,course_canva_link,custom_links,pre_question_form_link,pre_question_responses_link,free_gift_folder_link")
      .eq("workspace_id", membership.workspace_id).eq("id", courseId).maybeSingle(),
    loadPaymentGuideLink(courseId, membership.workspace_id),
  ]);
  if (error) throw new Error(`통합 진행정보 조회 실패: ${error.code}`);
  if (!course) notFound();
  const paymentGuideUrl = paymentGuide.enabled ? paymentGuide.url : "";
  const requiredLinks = [
    { label: "무료단톡방-유튜브 라이브 링크", value: course.free_kakao_room_1_short_link },
    { label: "사후세일즈 페이지", value: openableQuickLink(course.free_gift_short_link) || course.free_gift_link },
    { label: "결제안내 페이지", value: openableQuickLink(course.payment_guide_short_link) || paymentGuideUrl },
    { label: "교안 링크", value: courseTeachingLink(course) },
    { label: "사전질문지", value: course.pre_question_form_link },
    { label: "응답지 주소", value: course.pre_question_responses_link },
    { label: "무료선물 폴더", value: course.free_gift_folder_link },
  ];
  const pages = getCourseNavigationItems(courseId).filter(item =>
    item.kind === "webinar-messages" || item.kind === "webinar" || item.kind === "ads");
  return (
    <main className="w-full min-w-0 space-y-6 px-5 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={courseDetailPath(courseId)} className="text-sm text-muted-foreground underline underline-offset-4">
            {[course.instructor_name, course.name, formatDashboardCohort(course.cohort)].filter(Boolean).join(" · ")}
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">통합 진행정보</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkCopyDialog showLabel paymentQr={course.paymentLink || course.basicPaymentPageLink || ""} inquiryQr={course.inquiry_link || ""}
            freeGiftLink={course.free_gift_link || ""} freeGiftShortLink={course.free_gift_short_link || ""}
            paymentGuideLink={paymentGuideUrl} paymentGuideShortLink={course.payment_guide_short_link || ""} />
          <CourseExtraMenu courseId={courseId} compact />
        </div>
      </header>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">필수 링크</h2>
        <dl className="text-sm">{requiredLinks.map(({ label, value }) =>
          <Address key={label} label={label} value={value} />)}</dl>
        {paymentGuide.failed && !course.payment_guide_short_link && <p role="alert" className="text-sm text-destructive">결제안내 페이지를 조회하지 못했습니다. 새로고침해 주세요.</p>}
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">웨비나 운영</h2>
        <dl className="text-sm">
          <Address label="지령창" value={course.webinar_command_deck_url || DEFAULT_WEBINAR_COMMAND_DECK_URL} />
          <Address label="플친 응대" value="https://business.kakao.com/space/10203636/channel/_xomzxgn/chats?t_src=business_partnercenter&t_ch=lnb&t_obj=%EB%82%B4%EC%B1%84%ED%8C%85_%ED%81%B4%EB%A6%AD" />
        </dl>
        <nav className="mt-2 grid gap-2 lg:grid-cols-3" aria-label="강의 운영 페이지">
          {pages.map(page => <div key={page.kind} className="flex items-center gap-2 rounded-lg border p-2">
            <span className="mr-auto text-sm font-medium">{page.label}</span>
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
    </main>
  );
}
