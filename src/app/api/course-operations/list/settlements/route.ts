import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { loadCourseSettlementOverview, type CourseSettlementOverview } from "@/lib/course-settlements/preliminary-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const concurrency = 4;

export async function GET() {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const admin = createAdminClient();
    const { data, error } = await admin.from("courses").select("id")
      .eq("workspace_id", membership.workspace_id).eq("status", "completed");
    if (error) throw new Error(`완료 강의 조회 실패 (${error.code}): ${error.message}`);

    const courseIds = (data ?? []).map(row => row.id as string);
    const settlements: Record<string, CourseSettlementOverview | null> = {};
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, courseIds.length) }, async () => {
      while (next < courseIds.length) {
        const courseId = courseIds[next++];
        // One course with broken data should not hide the totals of the others.
        settlements[courseId] = await loadCourseSettlementOverview(admin, courseId, membership.workspace_id)
          .catch(() => null);
      }
    }));
    return Response.json({ settlements }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
