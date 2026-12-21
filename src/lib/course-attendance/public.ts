import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { defaultDesign, type PublicBook } from "./model";

export function attendanceOrigin() {
  return new URL(process.env.ATTENDANCE_PUBLIC_ORIGIN || process.env.COURSE_AD_PUBLIC_ORIGIN || "https://bizupclass.net").origin;
}
export function courseTitle(course: { name: string; cohort: string | null }) {
  return course.name + (course.cohort ? " " + formatDashboardCohort(course.cohort) : "");
}
export async function publicBook(id: string): Promise<PublicBook | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await createAdminClient().from("course_attendance_books")
    .select("round,notice,design,courses!inner(name,cohort)").eq("id", id).eq("published", true).maybeSingle();
  if (error) throw new Error("출석부를 불러오지 못했습니다.");
  if (!data) return null;
  return { title: courseTitle(Array.isArray(data.courses) ? data.courses[0] : data.courses),
    round: data.round, entry: data.design?.entry ?? defaultDesign(data.notice).entry };
}
