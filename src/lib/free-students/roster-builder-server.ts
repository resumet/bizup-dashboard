import "server-only";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { Applicant } from "./model";
import { FreeStudentsError } from "./server";
import { addPaidApplicantContacts, isUnpaidApplicant, type PaidApplicantContacts } from "./unpaid";

type BuilderContext = {
  admin: ReturnType<typeof createAdminClient>;
  course: { id: string; workspace_id: string; instructor_name: string | null };
  user: { id: string };
};
type Course = { id: string; name: string; cohort: string | null; free_webinar_at: string | null };
type CourseWithRoster<T> = Course & { course_free_students: T | null };

function workspaceCourses({ admin, course }: BuilderContext, columns: string) {
  return admin.from("courses").select(columns).eq("workspace_id", course.workspace_id);
}

export async function listRosterBuilderCourses(context: BuilderContext) {
  const courses: (CourseWithRoster<{ applicant_count: number }> & { instructor_name: string | null })[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await workspaceCourses(context, "id,name,cohort,instructor_name,free_webinar_at,course_free_students(applicant_count)")
      .order("name").order("id").range(offset, offset + 499).returns<typeof courses>();
    if (error) throw new FreeStudentsError("강의별 무료수강생 수를 불러오지 못했습니다.", 500);
    courses.push(...data);
    if (data.length < 500) break;
  }
  const currentInstructor = context.course.instructor_name?.trim();
  return sortByNearestWebinar(courses).map(course => {
    const instructorName = course.instructor_name?.trim() ?? "";
    return {
      id: course.id, name: course.name, cohort: course.cohort, instructorName,
      count: course.course_free_students?.applicant_count ?? 0,
      showInitially: course.id === context.course.id || (instructorName !== "" && instructorName === currentInstructor),
    };
  });
}

export async function loadRosterBuilderApplicants(
  context: BuilderContext, courseIds: readonly string[], excludePaidCourseIds: readonly string[],
) {
  const selectedIds = [...new Set(courseIds)];
  const exclusionIds = [...new Set(excludePaidCourseIds)];
  if (!selectedIds.length || exclusionIds.some(id => !selectedIds.includes(id))) {
    throw new FreeStudentsError("명단에 포함할 강의와 결제자 제외 대상을 확인해 주세요.");
  }

  const courses: CourseWithRoster<{ rows: Applicant[] }>[] = [];
  for (let start = 0; start < selectedIds.length; start += 20) {
    const ids = selectedIds.slice(start, start + 20);
    const { data, error } = await workspaceCourses(context, "id,name,cohort,free_webinar_at,course_free_students(rows)")
      .in("id", ids).order("name").order("id").returns<typeof courses>();
    if (error) throw new FreeStudentsError("선택한 무료수강생 명단을 불러오지 못했습니다.", 500);
    if (data.length !== ids.length) throw new FreeStudentsError("현재 워크스페이스에서 선택할 수 없는 강의가 있습니다.", 400);
    courses.push(...data);
  }

  const contacts: PaidApplicantContacts = { phones: new Set(), emails: new Set() };
  for (let start = 0; start < exclusionIds.length; start += 4) {
    await Promise.all(exclusionIds.slice(start, start + 4).map(async id => {
      const { data, error } = await context.admin.rpc("paid_roster_snapshot", { p_course_id: id, p_actor_id: context.user.id });
      if (error || !Array.isArray(data?.orders) || !Array.isArray(data?.enrollments)) {
        throw new FreeStudentsError("선택한 강의의 결제자 명단을 확인하지 못했습니다. 다시 시도해 주세요.", 500);
      }
      addPaidApplicantContacts(contacts, data as RosterSnapshot);
    }));
  }
  const selectedCourses = sortByNearestWebinar(courses).map(course => {
    const rows = course.course_free_students?.rows ?? [];
    return {
      id: course.id, name: course.name, cohort: course.cohort,
      rows: exclusionIds.length ? rows.filter(row => isUnpaidApplicant(row, contacts)) : rows,
    };
  });
  return { courses: selectedCourses, excludedPhones: contacts.phones };
}
