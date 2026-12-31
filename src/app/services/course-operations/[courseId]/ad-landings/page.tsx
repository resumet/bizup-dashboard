import { loadFreeStudents } from "@/lib/free-students/server";
import { formatApplicantDateTime } from "@/lib/free-students/model";
import { landingMetrics, metricRate } from "@/lib/course-ad-landings/metrics";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { AdLandingLinks } from "@/components/course-operations/ad-landing-links";
import { LandingDirectoryButton } from "@/components/course-operations/landing-directory-button";
import { salesContext } from "@/lib/post-sales/server";
import { publicLandingOrigin } from "@/lib/course-ad-landings/server";
import { sourceLabel, variants, variantLabel } from "@/lib/course-ad-landings/model";

export default async function CourseAdLandings({params}:{params:Promise<{courseId:string}>}) {
  const {courseId} = await params;
  const {admin,course} = await salesContext(courseId);
  const [settings,metrics,snapshot,links] = await Promise.all([
    admin.from("course_ad_landings").select("variant,published").eq("course_id",courseId),
    admin.from("course_landing_metrics").select("source,visits,clicks,started_at").eq("course_id",courseId),
    loadFreeStudents(admin,courseId),
    admin.from("courses").select("google_ad_short_link,kakao_ad_short_link,naver_ad_short_link").eq("id",courseId).single(),
  ]);
  if (settings.error || metrics.error || links.error) throw new Error("광고 랜딩페이지를 불러오지 못했습니다.");
  const {bySource,sum} = landingMetrics(metrics.data,snapshot?.rows ?? []);
  const count = (n:number) => n.toLocaleString("ko-KR");
  function cells(row:typeof sum) {
    return <>
      <td>{count(row.visits)}회</td><td>{count(row.clicks)}회</td>
      <td>{metricRate(row.clicks,row.visits)}</td>
      <td>{snapshot ? count(row.total)+"명" : "—"}</td>
      <td>{snapshot && (row.visits || row.clicks) ? count(row.conversions)+"명" : "—"}</td>
      <td>{snapshot ? metricRate(row.conversions,row.clicks) : "—"}</td>
    </>;
  }
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">{course.name} · 광고 랜딩페이지 관리</h1>
      <div className="flex flex-wrap items-center gap-2"><LandingDirectoryButton /><CourseHeaderActions courseId={courseId} /></div>
    </header>
    <Tabs defaultValue={settings.data.some(row=>row.variant==="domestic") ? "domestic" : settings.data.some(row=>row.variant==="google") ? "google" : "domestic"}>
      <TabsList aria-label="랜딩페이지 유형">
        <TabsTrigger value="domestic">국내매체</TabsTrigger>
        <TabsTrigger value="google">구글</TabsTrigger>
      </TabsList>
      {variants.map(variant => {
      const landing = settings.data?.find(row => row.variant === variant);
      return <TabsContent forceMount key={variant} value={variant} className="min-w-0 space-y-4 rounded-xl border p-5 data-[state=inactive]:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{variantLabel[variant]} 랜딩 제작</h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="rounded-full">{landing?.published ? "공개 중" : "비공개"}</Badge>
            {variant === "domestic" && landing && <Button asChild size="sm" variant="outline">
              <Link href={`/services/course-operations/${courseId}/ad-landings/google/edit?copy=domestic`}>구글 전용으로 복사</Link>
            </Button>}
            <Button asChild size="sm"><Link href={`/services/course-operations/${courseId}/ad-landings/${variant}/edit`}>{landing ? "수정하기" : "만들기"}</Link></Button>
          </div>
        </div>
        {landing?.published ? <AdLandingLinks {...{courseId,variant}} origin={publicLandingOrigin()}
          saved={{naver:links.data.naver_ad_short_link,kakao:links.data.kakao_ad_short_link,google:links.data.google_ad_short_link}} />
          : <p className="text-sm text-muted-foreground">랜딩페이지를 공개하면 매체별 UTM 주소와 단축링크를 만들 수 있습니다.</p>}
      </TabsContent>;
    })}</Tabs>
    <section className="space-y-3 rounded-xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">매체별 랜딩 성과</h2>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted-foreground">{snapshot ? "명단 갱신 "+formatApplicantDateTime(snapshot.updated_at) : "명단 미등록"}</span>
          <Button asChild variant="outline" size="sm"><Link href={`/services/course-operations/${courseId}/free-students`}>무료수강생 관리</Link></Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-right text-sm tabular-nums [&_td]:p-3 [&_th]:p-3">
          <thead className="bg-muted"><tr>
            <th className="text-left">매체 / 측정 시작</th><th>방문</th><th>신청 버튼 클릭</th><th>클릭률</th>
            <th>노바 전체 신청</th><th>측정 후 신청</th><th>클릭 대비 전환율</th>
          </tr></thead>
          <tbody>{bySource.map(row=><tr className="border-b" key={row.source}>
            <th className="text-left">{sourceLabel[row.source]}
              <span className="block text-xs font-normal text-muted-foreground">{row.started ? formatApplicantDateTime(row.started) : "측정 전"}</span>
            </th>{cells(row)}
          </tr>)}</tbody>
          <tfoot className="bg-muted/50 font-semibold"><tr><th className="text-left">합계</th>{cells(sum)}</tr></tfoot>
        </table>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">클릭률은 방문 대비 클릭 횟수입니다. 전환율은 매체별 측정 시작 이후 신청자 수를 클릭 횟수로 나눈 추정치입니다.
        같은 UTM을 쓰는 다른 경로의 신청도 포함될 수 있으며, 신청 시각이 없는 경우 전체 신청에만 포함합니다. 신청 수는 무료수강생 명단을 업데이트하면 반영됩니다.</p>
    </section>
  </main>;
}
