import type { ActiveCourseStatus, CourseStatus } from "./course-status";

export const COURSE_LIST_COLLAPSIBLE_STATUS_ORDER = [
  "preparing",
  "completed",
  "canceled",
  "on_hold",
] as const satisfies readonly Exclude<CourseStatus, ActiveCourseStatus>[];

export const COURSE_LIST_INITIAL_OPEN_STATUSES = {
  preparing: true,
  completed: false,
  canceled: false,
  on_hold: false,
} as const;

export { getCourseNavigationItems as getCourseManagementDestinations } from "./course-menu";

export function formatCourseWbsProgress(
  overdueItemCount: number,
  totalItemCount: number,
) {
  return `일정 지남 ${overdueItemCount.toLocaleString("ko-KR")}개 / 전체 ${totalItemCount.toLocaleString("ko-KR")}개`;
}
