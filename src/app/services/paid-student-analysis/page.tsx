import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { PaidStudentTable } from "@/components/course-operations/paid-student-table";
import { loadPaidStudentAnalysis } from "@/lib/course-operations/paid-student-analysis-server";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createClient } from "@/lib/supabase/server";

async function StudentAnalysis() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const data = await loadPaidStudentAnalysis(await createClient(), user.id);
  if (!data) notFound();
  return <PaidStudentTable {...data} />;
}

export default function PaidStudentAnalysisPage() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-[1800px] space-y-6 px-5 py-8 lg:px-8">
      <h1 className="text-2xl font-semibold">유료 수강생 분석</h1>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">강의별 수강 명단과 신청·결제 기록을 대조하고 있습니다.</p>}>
        <StudentAnalysis />
      </Suspense>
    </main>
  );
}
