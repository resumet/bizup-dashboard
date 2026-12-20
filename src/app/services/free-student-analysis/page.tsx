import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { FreeStudentRanking } from "@/components/course-operations/free-student-ranking";
import { loadFreeStudentAnalysis } from "@/lib/course-operations/free-student-analysis-server";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createClient } from "@/lib/supabase/server";

async function Analysis() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const data = await loadFreeStudentAnalysis(await createClient(), user.id);
  if (!data) notFound();
  return <FreeStudentRanking {...data} />;
}

export default function FreeStudentAnalysisPage() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-[1800px] space-y-6 px-5 py-8 lg:px-8">
      <h1 className="text-2xl font-semibold">무료 수강생 분석</h1>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">강의별 무료 신청 명단을 집계하고 있습니다.</p>}>
        <Analysis />
      </Suspense>
    </main>
  );
}
