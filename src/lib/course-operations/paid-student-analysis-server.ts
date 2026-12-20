import "server-only";
import { loadPaidRosterSnapshot } from "@/lib/course-orders/server";
import { freeStudentRosters, studentCourseLabels } from "./student-rosters-server";
import { loadReportCourses } from "@/lib/reports/courses-server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { COURSE_STATUSES } from "./course-status";
import { courseStudentEntries, createStudentAnalysis } from "./paid-student-analysis";

export async function loadPaidStudentAnalysis(client: SupabaseClient, userId: string) {
  const courses = await loadReportCourses(client, userId, COURSE_STATUSES);
  if (!courses) return null;
  const admin = createAdminClient();
  const labels = studentCourseLabels(courses);
  const entries: ReturnType<typeof courseStudentEntries> = [];
  for (let start = 0; start < courses.length; start += 4) {
    const batch = await Promise.all(courses.slice(start, start + 4).map(async course =>
      courseStudentEntries(course.id, await loadPaidRosterSnapshot(admin, course.id, userId))));
    for (const group of batch) entries.push(...group);
  }

  const analysis = createStudentAnalysis(entries);
  if (entries.length) {
    for await (const { courseId, rows } of freeStudentRosters(admin, courses)) analysis.addApplications(courseId, rows);
  }
  return { labels, students: analysis.rows() };
}
