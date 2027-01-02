import "server-only";
import { COURSE_STATUSES } from "@/lib/course-operations/course-status";
import { countMembership, totalMembership } from "@/lib/free-students/membership";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createClient } from "@/lib/supabase/server";
import { loadReportCourses } from "./courses-server";

type FlagRow = { course_id: string; flags: Record<string, number> };

export async function loadFreeApplicantReport() {
  const user = await getCurrentUser();
  if (!user) return null;
  const courses = await loadReportCourses(await createClient(), user.id, COURSE_STATUSES);
  if (!courses) return null;
  const byCourse = new Map<string, Record<string, number>>();
  const admin = createAdminClient();
  for (let i = 0; i < courses.length; i += 500) {
    const batch = courses.slice(i, i + 500);
    const { data, error } = await admin.rpc("free_applicant_membership_counts", {
      p_workspace_id: batch[0].workspace_id,
      p_course_ids: batch.map(course => course.id),
    });
    if (error || !Array.isArray(data)) throw new Error("무료강의 신청자 집계 실패", { cause: error });
    for (const row of data as FlagRow[]) byCourse.set(row.course_id, row.flags);
  }
  const rows = courses.flatMap(course => {
    const flags = byCourse.get(course.id);
    return flags ? [{ course, ...countMembership(flags) }] : [];
  });
  return { rows, total: totalMembership(rows) };
}
