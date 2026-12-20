import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadReportCourses } from "@/lib/reports/courses-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { COURSE_STATUSES } from "./course-status";
import { createFreeStudentAnalysis } from "./free-student-analysis";
import { freeStudentRosters, studentCourseLabels } from "./student-rosters-server";

export async function loadFreeStudentAnalysis(client: SupabaseClient, userId: string) {
  const courses = await loadReportCourses(client, userId, COURSE_STATUSES);
  if (!courses) return null;
  const analysis = createFreeStudentAnalysis();
  for await (const { courseId, rows } of freeStudentRosters(createAdminClient(), courses)) {
    analysis.addApplications(courseId, rows);
  }
  return { labels: studentCourseLabels(courses), ...analysis.result() };
}
