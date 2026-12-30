import { redirect } from "next/navigation";
import Link from "next/link";
import { hasAdminAccess } from "@/lib/admin/access";
import { ArrowLeft } from "lucide-react";

import { StudentSettlementOverview } from "@/components/course-operations/student-settlement-overview";
import { StudentComparisonDialog } from "@/components/course-operations/student-comparison-dialog";
import { BackLink } from "@/components/layout/back-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { loadStudentSettlementCourseSummaries } from "@/lib/course-operations/student-settlement-summary-server";
import type { StudentSettlementCourseSummary } from "@/lib/course-operations/student-settlement-summary";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function StudentSettlementsPage() {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);

  let courses: StudentSettlementCourseSummary[] = [];
  let loadError = "";
  try {
    courses = await loadStudentSettlementCourseSummaries(
      membership.workspace_id,
    );
  } catch (error) {
    loadError =
      error instanceof Error
        ? error.message
        : "수강생관리 및 정산 목록을 불러오지 못했습니다.";
  }

  return (
    <main className="min-h-screen">
      <header className="border-b bg-background">
        <div className="mx-auto flex min-h-18 max-w-[1900px] flex-wrap items-center gap-y-2 px-5 py-3 lg:px-8">
          <Button variant="ghost" size="sm" asChild>
            <BackLink href="/work">
              <ArrowLeft />뒤로가기
            </BackLink>
          </Button>
          <div className="mx-3 h-5 w-px bg-border" />
          <span className="min-w-0 flex-1 font-semibold">수강생관리 및 정산</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {hasAdminAccess(user.email, membership.role) && (
              <Button asChild variant="outline">
                <Link prefetch={false} href="/services/course-operations/students-settlements/monthly">월별 통합정산</Link>
              </Button>
            )}
            <StudentComparisonDialog />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1900px] px-5 py-10 lg:px-8">
        {loadError ? (
          <Alert variant="destructive">
            <AlertTitle>목록을 불러오지 못했습니다</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : (
          <StudentSettlementOverview courses={courses} />
        )}
      </div>
    </main>
  );
}
