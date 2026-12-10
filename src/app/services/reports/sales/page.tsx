import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/layout/back-link";
import { SalesReport } from "@/components/reports/sales-report";
import { Button } from "@/components/ui/button";
import { COURSE_STATUSES } from "@/lib/course-operations/course-status";
import type { DashboardSearchCourseRow } from "@/lib/dashboard/course-metadata";
import { loadReportCourses } from "@/lib/reports/courses-server";
import { loadSalesFinances } from "@/lib/reports/sales-finance";
import { loadSalesMarketingMetrics } from "@/lib/reports/sales-marketing";
import type { SalesReportRow } from "@/lib/reports/sales-metrics";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createClient } from "@/lib/supabase/server";

async function CourseSales({ client, userId, courses }: {
  client: SupabaseClient;
  userId: string;
  courses: (DashboardSearchCourseRow & { workspace_id: string })[];
}) {
  if (!courses.length) return <SalesReport rows={[]} />;
  const workspaceId = courses[0].workspace_id;
  const [finances, marketing] = await Promise.allSettled([
    loadSalesFinances(createAdminClient(), workspaceId, userId, courses.map(course => course.id)),
    loadSalesMarketingMetrics(client, workspaceId, courses),
  ]);
  const failures: string[] = [];
  for (const [label, result] of [["수강·매출·정산", finances], ["광고·웨비나", marketing]] as const) {
    if (result.status === "rejected") {
      failures.push(label);
      console.error("매출 보고서 조회 실패", label, result.reason instanceof Error ? result.reason.message : "조회 오류");
    }
  }
  const rows = courses.map((course): SalesReportRow => {
    const finance = finances.status === "fulfilled" ? finances.value.get(course.id) : null;
    const ads = marketing.status === "fulfilled" ? marketing.value.get(course.id) : null;
    return {
      course,
      adSpendSource: ads?.adSpend != null ? "광고성과" : finance?.paidAdSpend != null ? "정산" : undefined,
      landingLeadsSource: ads?.landingLeads != null ? "광고성과" : finance?.rosterLandingLeads != null ? "무료 신청 명단" : undefined,
      metrics: {
        freeStudents: finance?.freeStudents ?? null,
        paidStudents: finance?.paidStudents ?? null,
        revenue: finance?.revenue ?? null,
        appearanceFee: finance?.appearanceFee ?? null,
        rsFee: finance?.rsFee ?? null,
        liveAttendees: ads?.liveAttendees ?? null,
        adSpend: ads?.adSpend ?? finance?.paidAdSpend ?? null,
        adLeads: ads?.adLeads ?? null,
        landingLeads: ads?.landingLeads ?? finance?.rosterLandingLeads ?? null,
        chatMembers: ads?.chatMembers ?? null,
      },
    };
  });
  return (
    <>
      {failures.length > 0 && (
        <p role="alert" className="rounded-lg border px-4 py-3 text-sm">
          {failures.join(", ")} 자료를 불러오지 못했습니다. 페이지를 새로고침해 주세요.
        </p>
      )}
      <SalesReport rows={rows} />
    </>
  );
}

export default async function SalesReportPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const client = await createClient();
  const courses = await loadReportCourses(client, user.id, COURSE_STATUSES);
  if (!courses) notFound();
  return (
    <main className="mx-auto min-w-0 max-w-[1900px] space-y-6 px-5 py-8 lg:px-8">
      <header className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <BackLink href="/services/reports" aria-label="보고서로 돌아가기" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">매출 보고서</h1>
      </header>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">강의별 매출을 불러오는 중입니다.</p>}>
        <CourseSales client={client} userId={user.id} courses={courses} />
      </Suspense>
    </main>
  );
}
