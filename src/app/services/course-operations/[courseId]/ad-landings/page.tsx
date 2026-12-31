import Link from "next/link";
import { AdLandingNotifications } from "@/components/course-operations/ad-landing-notifications";
import { templates } from "@/lib/course-ad-landings/notification-content";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { AdLandingLinks } from "@/components/course-operations/ad-landing-links";
import { LandingDirectoryButton } from "@/components/course-operations/landing-directory-button";
import { salesContext } from "@/lib/post-sales/server";
import { publicLandingOrigin } from "@/lib/course-ad-landings/server";
import { sourceLabel, variants, variantLabel, type Variant } from "@/lib/course-ad-landings/model";

function statusLabel(value: string | null) {
  return value === "accepted" ? "접수" : value === "failed" ? "실패" : value === "unknown" ? "확인 필요" : "—";
}

export default async function CourseAdLandings({params, searchParams}: {
  params: Promise<{courseId:string}>; searchParams: Promise<{page?:string}>;
}) {
  const {courseId} = await params;
  const {admin,course} = await salesContext(courseId);
  const page = Math.max(1, Math.min(Number.parseInt((await searchParams).page || "1",10) || 1, 1_000_000));
  const limit = 50;
  const [settings, notices, applicants] = await Promise.all([
    admin.from("course_ad_landings").select("variant,published").eq("course_id",courseId),
    admin.from("course_ad_notice_settings").select("started_at,revision,notify_alimtalk,notify_lms,alimtalk_template,lms_template,free_chat_code,notification_schedule").eq("course_id",courseId).maybeSingle(),
    admin.from("course_ad_applications").select("applied_at,applicant_name,phone,variant,source,medium,campaign,placement,marketing_consent,alimtalk_status,lms_status,alimtalk_template_error,lms_template_error",{count:"exact"})
      .eq("course_id",courseId).order("applied_at",{ascending:false}).order("kakao_id").range((page-1)*limit,page*limit-1),
  ]);
  if (settings.error || notices.error || applicants.error) throw new Error("랜딩페이지와 신청 명단을 불러오지 못했습니다.");
  const config = notices.data;
  const date = new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"medium"});
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">{course.name} · 광고 랜딩</h1>
      <div className="flex flex-wrap items-center gap-2"><LandingDirectoryButton /><CourseHeaderActions courseId={courseId} /></div>
    </header>
    <div className="grid gap-4 lg:grid-cols-2">{variants.map(variant => {
      const landing = settings.data?.find(row => row.variant === variant);
      return <section key={variant} className="min-w-0 space-y-3 rounded-xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{variantLabel[variant]} 랜딩 제작</h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="rounded-full">{landing?.published ? "공개 중" : "비공개"}</Badge>
            {variant === "domestic" && landing && <Button asChild size="sm" variant="outline">
              <Link href={`/services/course-operations/${courseId}/ad-landings/google/edit?copy=domestic`}>구글 전용으로 복사</Link>
            </Button>}
            <Button asChild size="sm"><Link href={`/services/course-operations/${courseId}/ad-landings/${variant}/edit`}>만들기</Link></Button>
          </div>
        </div>
        {landing?.published && <AdLandingLinks {...{courseId,variant}} origin={publicLandingOrigin()} />}
      </section>;
    })}</div>
    <AdLandingNotifications courseId={courseId} initialRunning={!!config?.started_at} initialRevision={config?.revision ?? null} saved={config?.notification_schedule ?? []} initial={{
      alimtalk: config?.notify_alimtalk ?? false, lms: config?.notify_lms ?? false, code: config?.free_chat_code ?? "",
      immediate: { alimtalk: config?.alimtalk_template ?? templates.alimtalk, lms: config?.lms_template ?? templates.lms },
    }} />
    <section className="space-y-3"><h2 className="text-xl font-semibold">광고 랜딩 신청자 ({(applicants.count || 0).toLocaleString("ko-KR")}명)</h2>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["신청 일시","이름","전화번호","랜딩","유입 매체","UTM 매체 유형","캠페인","광고 지면","마케팅 수신","알림톡","문자"].map(label=><th key={label} className="whitespace-nowrap border-b p-2">{label}</th>)}</tr></thead>
      <tbody>{applicants.data?.map((row,index)=><tr key={index}>{[date.format(new Date(row.applied_at)),row.applicant_name,row.phone,variantLabel[row.variant as Variant],sourceLabel[row.source],row.medium,row.campaign,row.placement,row.marketing_consent ? "동의" : "미동의",row.alimtalk_template_error ? <span className="block w-52 whitespace-normal text-destructive">{row.alimtalk_template_error}</span> : statusLabel(row.alimtalk_status),row.lms_template_error ? <span className="block w-52 whitespace-normal text-destructive">{row.lms_template_error}</span> : statusLabel(row.lms_status)].map((value,i)=><td key={i} className="whitespace-nowrap border-b p-2">{value || "—"}</td>)}</tr>)}</tbody></table></div>
      {!applicants.data?.length && <p>접수된 신청이 없습니다.</p>}
      <nav className="flex gap-4">{page > 1 && <Link href={`?page=${page-1}`}>이전</Link>}{page*limit < (applicants.count || 0) && <Link href={`?page=${page+1}`}>다음</Link>}</nav>
    </section>
  </main>;
}
