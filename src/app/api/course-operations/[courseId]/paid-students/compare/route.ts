import { fetchSystemNovaStudents } from "@/lib/bizup-admin/students";
import { authorizeCourseOrders, CourseOrderError, courseOrderErrorResponse } from "@/lib/course-orders/server";
import { checkEnrollments, compareSystemNovaStudents, dashboardComparisonStudents, markSystemNovaEmployees } from "@/lib/course-orders/systemnova-comparison";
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
      return job ? loadJobEnrollmentRows(admin, job.id, job.latest_version, true) : [];
    }
    const [dashboard, nova] = await Promise.all([loadDashboard(), fetchSystemNovaStudents(novaId)]);
    let comparison = compareSystemNovaStudents(dashboardComparisonStudents(dashboard), nova);
    if (comparison.systemNovaOnly.length) {
      const { data, error } = await admin.rpc("match_paid_roster_employees", {
        p_workspace_id: course.workspace_id,
        p_candidates: comparison.systemNovaOnly.map(({ name, phone }) => ({ name, phone })),
      });
      if (error || !Array.isArray(data)) throw new CourseOrderError("임직원 여부를 확인하지 못했습니다. 다시 비교해 주세요.", 503);
      comparison = markSystemNovaEmployees(comparison, new Set<number>(data));
    }
    return Response.json({
      ...comparison, checks: checkEnrollments(dashboard, nova), novaCourseId: novaId, checkedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return courseOrderErrorResponse(error); }
}
