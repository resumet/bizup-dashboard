import { requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createClient } from "@/lib/supabase/server";
import { loadCreativeData } from "@/lib/ad-creative/server";
import { downloadCreativeWorkbook } from "@/lib/ad-creative/source";
import { creativeMediaFromWorkbook } from "@/lib/ad-creative/media";
import { extractGoogleSpreadsheetId } from "@/lib/ad-performance/sheet-workspace";
import { adPerformanceErrorResponse } from "@/lib/ad-performance/validation";

export const maxDuration = 90;
export async function GET() {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const source = await loadCreativeData(membership.workspace_id);
    const media = source.url ? creativeMediaFromWorkbook(await downloadCreativeWorkbook(extractGoogleSpreadsheetId(source.url))) : {};
    return Response.json({ media }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return adPerformanceErrorResponse(error);
  }
}
