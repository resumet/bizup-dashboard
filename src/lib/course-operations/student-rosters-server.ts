import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Applicant } from "@/lib/free-students/model";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import type { loadReportCourses } from "@/lib/reports/courses-server";

type Courses = NonNullable<Awaited<ReturnType<typeof loadReportCourses>>>;

export function studentCourseLabels(courses: Courses) {
  return Object.fromEntries(courses.map(course => [
    course.id,
    [course.instructor_name, course.name, course.cohort && formatDashboardCohort(course.cohort)].filter(Boolean).join(" · "),
  ]));
}

// Read only authorized course IDs, and release each large JSON batch before loading the next.
export async function* freeStudentRosters(admin: SupabaseClient, courses: Courses) {
  for (let start = 0; start < courses.length; start += 4) {
    const batch = courses.slice(start, start + 4);
    const { data, error } = await admin.from("courses").select("id,free:course_free_students(rows)")
      .eq("workspace_id", batch[0].workspace_id).in("id", batch.map(course => course.id))
      .returns<{ id: string; free: { rows: Applicant[] } | null }[]>();
    if (error || data.length !== batch.length) throw new Error("무료 신청 명단을 불러오지 못했습니다.", { cause: error });
    const byCourse = new Map(data.map(row => [row.id, row.free?.rows ?? []]));
    for (const course of batch) yield { courseId: course.id, rows: byCourse.get(course.id) ?? [] };
  }
}
