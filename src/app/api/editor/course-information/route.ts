import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireCourseOperationsUser, requireCourseOperationsMembership, courseOperationsApiError } from "@/lib/course-operations/server";
import { isSelectableCourse } from "@/lib/course-operations/course-status";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { readClasses, changedSession, type CurriculumRow, type PaidGift } from "@/lib/course-operations/information";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";

function label(row: { name: string; instructor_name: string | null; cohort: string | null }) {
  return [row.cohort && "(" + formatDashboardCohort(row.cohort) + ")", row.instructor_name, row.name].filter(Boolean).join(" · ");
}

export async function GET(request: Request) {
  try {
    const db = await createClient();
    const user = await requireCourseOperationsUser(db);
    const { workspace_id } = await requireCourseOperationsMembership(user.id);
    const id = new URL(request.url).searchParams.get("courseId");
    if (!id) {
      const { data, error } = await db.from("courses")
        .select("id,name,instructor_name,cohort,status,free_webinar_at")
        .eq("workspace_id", workspace_id);
      if (error) throw error;
      return Response.json(sortByNearestWebinar((data ?? []).filter(isSelectableCourse))
        .map(course => ({ id: course.id, label: label(course) })));
    }
    if (!z.uuid().safeParse(id).success) throw new Error("NOT_FOUND");
    const { data, error } = await db.from("courses").select(
      "id,name,instructor_name,cohort,course_info_revision,paid_course_sessions,paid_course_gifts,course_options(id,name,list_price,sale_price,sort_order)"
    ).eq("workspace_id", workspace_id).eq("id", id)
      .order("sort_order", { referencedTable: "course_options" }).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("NOT_FOUND");
    const classes = readClasses((data.paid_course_sessions ?? []) as CurriculumRow[]);
    const base = new Map(classes[0].sessions.map(row => [row.number, row]));
    return Response.json({
      id, name: data.name, label: label(data), revision: data.course_info_revision,
      instructor: data.instructor_name?.trim() ?? "",
      cohort: data.cohort?.trim().replace(/\s*기$/, "") ?? "",
      classes: classes.map(({ id, name, sessions }, index) => ({
        id, name: name || "클래스 " + (index + 1).toLocaleString("ko-KR"),
        sessions: sessions.map(({ id, number, format, date, time, timeUndecided, title, details }) => {
          const row = { id, number, format, date, time, timeUndecided, title, details };
          return { ...row, different: !index || changedSession(row, base.get(number)) };
        }),
      })),
      options: (data.course_options ?? []).map(row => ({ id: row.id, name: row.name, list: row.list_price, sale: row.sale_price })),
      gifts: ((data.paid_course_gifts ?? []) as PaidGift[]).filter(row => row.name.trim())
        .map(({ id, name, format, valueWon }) => ({ id, name, format, valueWon })),
    });
  } catch (error) { return courseOperationsApiError(error); }
}
