import { fetchSystemNovaStudents } from "@/lib/bizup-admin/students";
import { authorizeCourseOrders, CourseOrderError, courseOrderErrorResponse } from "@/lib/course-orders/server";
import { compareSystemNovaStudents, dashboardComparisonStudents } from "@/lib/course-orders/systemnova-comparison";
import { resolvePaidCourseId } from "@/lib/course-orders/systemnova-course-link";
import { loadJobEnrollmentRows } from "@/lib/jobs/server";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId } = await params;
    const { admin, course } = await authorizeCourseOrders(courseId);
    const novaId = await resolvePaidCourseId((course.basic_payment_page_link || course.payment_link || "").trim());
    if (!novaId) return Response.json({
      code: "COURSE_LINK_REQUIRED", message: "강의 상세의 링크 관리에서 기본 결제페이지 주소를 확인해 주세요.",
    }, { status: 422, headers: { "Cache-Control": "private, no-store" } });

    async function loadDashboard() {
      const { data: job, error } = await admin.from("course_jobs").select("id,latest_version")
        .eq("workspace_id", course.workspace_id).eq("course_id", courseId).eq("is_order_roster", true).maybeSingle();
      if (error) throw new CourseOrderError("유료수강생 명단을 조회하지 못했습니다.", 500);
      return job ? dashboardComparisonStudents(await loadJobEnrollmentRows(admin, job.id, job.latest_version, true)) : [];
    }
    const [dashboard, nova] = await Promise.all([loadDashboard(), fetchSystemNovaStudents(novaId)]);
    return Response.json(compareSystemNovaStudents(dashboard, nova), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return courseOrderErrorResponse(error); }
}
