import { isActiveCourseStatus } from "@/lib/course-operations/course-status";
import { getWebinarDayDifference, sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { toKoreaDate } from "@/lib/course-operations/schedule";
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
  instructor_nickname?: string | null;
  cohort: string | null;
  free_webinar_at: string | null;
  status: string;
};

function erpRange(webinarDay: string) {
  const offset = (days: number) => {
    const date = new Date(webinarDay + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  return { startDate: offset(-7), endDate: offset(7) };
}

export function pastErpCourses(rows: DashboardSearchCourseRow[], today: string) {
  return sortByNearestWebinar(rows.filter(row =>
    (isActiveCourseStatus(row.status) || row.status === "completed") &&
    (getWebinarDayDifference(row.free_webinar_at ?? "", today) ?? 0) < 0
  ), today).map(row => ({
    id: row.id,
    name: row.name,
    instructor: row.instructor_name,
    cohort: formatDashboardCohort(row.cohort),
    webinarDate: formatDashboardWebinarDate(row.free_webinar_at),
    range: erpRange(toKoreaDate(row.free_webinar_at ?? "")),
  }));
}

export function dashboardSearchCourses(orderedCourses: DashboardSearchCourseRow[]): DashboardCourseSearchItem[] {
  const active: DashboardCourseSearchItem[] = [];
  const preparing: DashboardCourseSearchItem[] = [];
  const completed: DashboardCourseSearchItem[] = [];
  for (const course of orderedCourses) {
    const { status } = course;
    if (!isActiveCourseStatus(status) && status !== "preparing" && status !== "completed") continue;
    const group = status === "preparing" ? preparing : status === "completed" ? completed : active;
    group.push({
      id: course.id,
      name: course.name,
      instructor: course.instructor_name,
      cohort: formatDashboardCohort(course.cohort),
      webinarDate: formatDashboardWebinarDate(course.free_webinar_at),
      status,
    });
  }
  return [...active, ...preparing, ...completed];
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
