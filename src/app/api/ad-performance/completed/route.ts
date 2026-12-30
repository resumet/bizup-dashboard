import { loadAdPerformanceIndex } from "@/lib/ad-performance/server";
import { adPerformanceErrorResponse } from "@/lib/ad-performance/validation";
import { requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const { dashboards, loadError } = await loadAdPerformanceIndex(membership.workspace_id, "completed");
    if (loadError) return Response.json({ message: loadError }, { status: 503 });
    return Response.json({ dashboards }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return adPerformanceErrorResponse(error);
  }
}
