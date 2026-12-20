import "server-only";
import { loadPaidRosterSnapshot } from "@/lib/course-orders/server";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { loadReportCourses } from "@/lib/reports/courses-server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { COURSE_STATUSES } from "./course-status";
import { courseStudentEntries, createStudentAnalysis } from "./paid-student-analysis";

export async function loadPaidStudentAnalysis(client: SupabaseClient, userId: string) {
  const courses = await loadReportCourses(client, userId, COURSE_STATUSES);
  if (!courses) return null;
  const admin = createAdminClient();
  const labels = Object.fromEntries(courses.map(course => [
    course.id,
    [course.instructor_name, course.name, course.cohort && formatDashboardCohort(course.cohort)].filter(Boolean).join(" · "),
  ]));
  const entries: ReturnType<typeof courseStudentEntries> = [];
  for (let start = 0; start < courses.length; start += 4) {
    const batch = await Promise.all(courses.slice(start, start + 4).map(async course =>
      courseStudentEntries(course.id, await loadPaidRosterSnapshot(admin, course.id, userId))));
    for (const group of batch) entries.push(...group);
  }

  const analysis = createStudentAnalysis(entries);
  // Free rosters are large JSON arrays. Match and release one batch at a time.
  for (let start = 0; entries.length && start < courses.length; start += 4) {
    const batch = courses.slice(start, start + 4);
    const { data, error } = await admin.from("courses").select("id,free:course_free_students(rows)")
      .eq("workspace_id", batch[0].workspace_id).in("id", batch.map(course => course.id))
      .returns<{ id: string; free: { rows: { phone: unknown; email: unknown }[] } | null }[]>();
    if (error || data.length !== batch.length) throw new Error("무료 신청 명단을 불러오지 못했습니다.", { cause: error });
    const byCourse = new Map(data.map(row => [row.id, row.free?.rows ?? []]));
    for (const course of batch) analysis.addApplications(course.id, byCourse.get(course.id) ?? []);
  }
  return { labels, students: analysis.rows() };
}
