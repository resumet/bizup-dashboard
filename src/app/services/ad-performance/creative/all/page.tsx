import Link from "next/link";
import { redirect } from "next/navigation";
import { CreativePerformance } from "@/components/ad-performance/creative-performance";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { loadCreativeData } from "@/lib/ad-creative/server";
import { loadAdPerformanceIndex } from "@/lib/ad-performance/server";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { courseCreativePeriod } from "@/lib/ad-creative/model";

export const dynamic = "force-dynamic";

export default async function AllCourseCreativePerformancePage() {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  const index = await loadAdPerformanceIndex(membership.workspace_id, "all");
  const dashboards = index.dashboards.filter(item => item.course?.instructorNickname);
  const sources = await Promise.all(dashboards.map(async dashboard => {
    const period = courseCreativePeriod(dashboard.startDate, null, dashboard.course?.freeWebinarAt);
    return {
      dashboard,
      data: await loadCreativeData(membership.workspace_id, {
        id: dashboard.course!.id,
        name: dashboard.course!.name,
        instructor_nickname: dashboard.course!.instructorNickname!,
        period,
      }),
    };
  }));
  return <main className="mx-auto min-h-screen max-w-[1900px] space-y-6 px-5 py-8 lg:px-8">
    <div className="flex items-center gap-3">
      <Button variant="ghost" size="icon-sm" asChild><Link href="/services/ad-performance"><ArrowLeft />뒤로가기</Link></Button>
      <h1 className="text-3xl font-semibold tracking-tight">소재성과 전체보기</h1>
    </div>
    {sources.length ? sources.map(({ dashboard, data }) => <section key={dashboard.id} className="space-y-3 border-t pt-6">
      <h2 className="text-2xl font-semibold">{dashboard.course!.name} <span className="text-base font-normal text-muted-foreground">· {dashboard.course!.instructorNickname}</span></h2>
      {data.rows.length ? <CreativePerformance key={dashboard.id} initialData={data} embedded /> : <p className="text-sm text-muted-foreground">해당 강의의 소재성과가 없습니다.</p>}
    </section>) : <p className="rounded-lg border p-8 text-center text-muted-foreground">강사 닉네임과 광고 대시보드가 설정된 강의가 없습니다.</p>}
  </main>;
}
