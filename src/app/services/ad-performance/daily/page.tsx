import { z } from "zod";
import { redirect } from "next/navigation";

import { AdPerformanceIndex } from "@/components/ad-performance/ad-performance-index";
import { loadAdPerformanceIndex } from "@/lib/ad-performance/server";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function AdPerformanceDailyPage({ searchParams }: { searchParams: Promise<{ courseId?: string }> }) {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  const data = await loadAdPerformanceIndex(membership.workspace_id);
  const courseId = z.uuid().safeParse((await searchParams).courseId);
  return <AdPerformanceIndex initialData={data} returnCourseId={courseId.success ? courseId.data : undefined} />;
}
