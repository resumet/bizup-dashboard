import type { DashboardCourseSearchItem } from "./menu-search";

const webinarDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
});

export type DashboardSearchCourseRow = {
  id: string;
  name: string;
  instructor_name: string;
  cohort: string | null;
  free_webinar_at: string | null;
  status: string;
};

export function dashboardSearchCourses(orderedCourses: DashboardSearchCourseRow[]): DashboardCourseSearchItem[] {
  return (["ongoing", "completed"] as const).flatMap((status) =>
    orderedCourses.filter((course) => course.status === status).map((course) => ({
      id: course.id,
      name: course.name,
      instructor: course.instructor_name,
      cohort: formatDashboardCohort(course.cohort),
      webinarDate: formatDashboardWebinarDate(course.free_webinar_at),
      status,
    })),
  );
}

export function formatDashboardWebinarDate(value: string | null | undefined) {
  if (!value || Number.isNaN(Date.parse(value))) return "—";

  const parts = webinarDateFormatter.formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";

  return `${part("year")}년 ${part("month")}월 ${part("day")}일(${part("weekday")})`;
}

export function formatDashboardCohort(value: string | null | undefined) {
  const cohort = value?.trim() ?? "";
  if (!cohort) return "기수 미정";
  return cohort.endsWith("기") ? cohort : `${cohort}기`;
}
