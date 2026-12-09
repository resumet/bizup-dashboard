import { isActiveCourseStatus, isCourseStatus } from "@/lib/course-operations/course-status";
import { getCourseListGroup } from "@/lib/course-operations/list-cache";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const status = new URL(request.url).searchParams.get("status");
    if (!isCourseStatus(status) || isActiveCourseStatus(status)) {
      return Response.json({ message: "조회할 강의 상태를 확인해 주세요." }, { status: 400 });
    }
    const membership = await requireCourseOperationsMembership(user.id);
    const todayKoreaDate = toKoreaDate(new Date().toISOString());
    const courses = await getCourseListGroup(membership.workspace_id, status, todayKoreaDate);
    return Response.json({ courses }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
