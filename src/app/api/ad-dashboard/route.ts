import { downloadCreativeWorkbook } from "@/lib/ad-creative/source";
import { parseWorkbook } from "@/lib/ad-dashboard/workbook";
import { adPerformanceErrorResponse } from "@/lib/ad-performance/validation";
import { isSelectableCourse } from "@/lib/course-operations/course-status";
import {
  requireCourseOperationsMembership,
  requireCourseOperationsUser,
} from "@/lib/course-operations/server";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 90;
const sourceId = "1tV5C6o_MBrX2UIp26fFJ-rXV2p3sFyorGZx_IVg8_4c";

export async function GET() {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const membership = await requireCourseOperationsMembership(user.id);
    const [book, result] = await Promise.all([
      downloadCreativeWorkbook(sourceId),
      createAdminClient()
        .from("courses")
        .select(
          "name,status,instructor_nickname,cohort,free_webinar_at,dashboards:ad_performance_dashboards(sheet:ad_performance_sheet_states(spreadsheet_id,sheet_name))",
        )
        .eq("workspace_id", membership.workspace_id)
        .eq("dashboards.service_scope", "bizup"),
    ]);
    if (result.error) throw new Error("강의 목록을 불러오지 못했습니다.");
    const { webinars, ...snapshot } = parseWorkbook(book);
    const courses = sortByNearestWebinar(
      result.data.filter(isSelectableCourse),
    ).flatMap((c) => {
      const month = toKoreaDate(c.free_webinar_at ?? "")
        .slice(2, 7)
        .replace("-", "");
      const links = c.dashboards
        .flatMap((d) => [d.sheet].flat())
        .filter((s) => s?.spreadsheet_id === sourceId);
      const sheet =
        links.find((s) => webinars.has(s?.sheet_name))?.sheet_name ??
        [...webinars].find(
          ([s, name]) =>
            s.startsWith(month + "_") &&
            (s.slice(5) === c.instructor_nickname ||
              name === c.instructor_nickname + "웨비나"),
        )?.[0];
      return sheet
        ? [
            {
              sheet,
              label: [c.instructor_nickname, c.name, c.cohort]
                .filter(Boolean)
                .join(" · "),
            },
          ]
        : [];
    });
    return Response.json(
      { ...snapshot, courses },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return adPerformanceErrorResponse(error);
  }
}
