import "server-only";
import { ACTIVE_COURSE_STATUSES, isActiveCourseStatus, type ActiveCourseStatus } from "@/lib/course-operations/course-status";
import { loadDashboardMenuSearchKeywordSettings } from "@/lib/admin/menu-search-keywords-storage";
import { loadBusinessTripDashboardSummary } from "@/lib/business-trip-reports/server";
import { formatWebinarCountdown, getWebinarDayDifference } from "@/lib/course-operations/webinar-proximity";
import { buildWbsDashboard, type WbsDashboardEntry } from "@/lib/course-wbs/dashboard";
import { parseWbsItems } from "@/lib/course-wbs/validation";
import { syncWebinarItem, webinarDateFromTimestamp } from "@/lib/course-wbs/webinar-date";
import { loadExternalMarketingProjects } from "@/lib/external-marketing/server";
import { formatCalendarTime, formatLocation } from "@/lib/shared-calendar/calendar";
import { type calendarContext, loadCalendarEvents } from "@/lib/shared-calendar/server";
import { loadCalendarWebinars } from "@/lib/shared-calendar/sources-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dashboardSearchCourses, formatDashboardCohort, formatDashboardWebinarDate, pastErpCourses, type DashboardSearchCourseRow } from "./course-metadata";
import { activeExternalMarketingCourses } from "./external-marketing";
import { loadDashboardLeaves } from "./leaves-server";
import { dashboardPreparationStatuses } from "./preparation-status";
import { loadDashboardCourseRows } from "./search-courses-server";

type HomeContext = Awaited<ReturnType<typeof calendarContext>>;

async function loadOngoingWbsEntries(workspaceId: string) {
  const admin = createAdminClient();
  const entries: WbsDashboardEntry[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.from("course_wbs")
      .select("course_id,items,courses!inner(status)")
      .eq("workspace_id", workspaceId)
      .in("courses.status", ACTIVE_COURSE_STATUSES)
      .order("updated_at", { ascending: false })
      .order("course_id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`WBS 목록 조회 실패: ${error.code}`);
    for (const row of data) entries.push({ courseId: row.course_id, items: parseWbsItems(row.items) });
    if (data.length < pageSize) return entries;
  }
}

function isActiveRow(course: DashboardSearchCourseRow): course is DashboardSearchCourseRow & { status: ActiveCourseStatus } {
  return isActiveCourseStatus(course.status);
}

function homeWbs(rows: DashboardSearchCourseRow[], entries: WbsDashboardEntry[], today: string) {
  const courses = rows.filter(isActiveRow).map((course) => ({
    id: course.id,
    name: course.name,
    cohort: course.cohort ?? "",
    instructorName: course.instructor_name ?? "",
    webinarAt: course.free_webinar_at,
    status: course.status,
  }));
  const byId = new Map(courses.map((course) => [course.id, course]));
  const dashboard = buildWbsDashboard(entries, courses, new Date(`${today}T00:00:00+09:00`));
  const tasks = [
    ...dashboard.overdueTasks.map((task) => ({ ...task, timing: "overdue" as const })),
    ...dashboard.upcomingTasks.map((task) => ({
      ...task,
      timing: task.scheduledDate === today ? "today" as const : "upcoming" as const,
    })),
  ].flatMap((task) => {
    const course = byId.get(task.courseId);
    return course ? [{ ...task, courseName: course.name, instructorName: course.instructorName }] : [];
  });
  const schedules = entries.map((entry) => ({
    courseId: entry.courseId,
    items: syncWebinarItem(entry.items, webinarDateFromTimestamp(byId.get(entry.courseId)?.webinarAt ?? null)),
  }));
  return { statuses: dashboardPreparationStatuses(courses, schedules), tasks };
}

async function loadSchedules(context: HomeContext, today: string) {
  const range = { from: today, to: today };
  const [events, webinars] = await Promise.all([
    loadCalendarEvents(context.supabase, context.workspaceId, range).catch(() => null),
    loadCalendarWebinars(context.supabase, context.workspaceId, range).catch(() => null),
  ]);
  if (!events && !webinars) return null;
  return [
    ...(events ?? []).map((event) => ({
      id: `event:${event.id}`,
      title: event.title,
      time: formatCalendarTime(event),
      detail: event.course?.name ?? event.meeting_type.name,
      location: formatLocation(event.location_kind, event.location_text),
      href: "/calendar",
      startMinutes: event.time_tbd ? 1440 : event.start_minutes,
    })),
    ...(webinars ?? []).map((event) => ({
      id: event.id,
      title: event.title.replace(/^웨비나 · /u, ""),
      time: event.time_label,
      detail: "무료 웨비나",
      location: "온라인",
      href: event.href,
      startMinutes: event.start_minutes,
    })),
  ].sort((left, right) => left.startMinutes - right.startMinutes || left.title.localeCompare(right.title, "ko"));
}

export function loadHomeDashboard(context: HomeContext, today: string) {
  const { workspaceId } = context;
  const courseRows = loadDashboardCourseRows(context.supabase, workspaceId);
  const keywords = loadDashboardMenuSearchKeywordSettings(workspaceId).then((settings) => settings.keywords).catch(() => ({}));
  return {
    erpCourses: courseRows.then(rows => pastErpCourses(rows, today)).catch(() => null),
    webinarBriefs: courseRows.then(rows => rows.flatMap(course => {
      const day = getWebinarDayDifference(course.free_webinar_at ?? "", today);
      if (day !== 0 && day !== -1) return [];
      return [{ id: course.id, label: [course.instructor_name, course.name, formatDashboardCohort(course.cohort)].filter(Boolean).join(" · "), timing: day === 0 ? "오늘" : "어제" }];
    })).catch(() => null),
    search: Promise.all([courseRows.catch(() => []), keywords])
      .then(([rows, customKeywords]) => ({ courses: dashboardSearchCourses(rows), customKeywords })),
    courses: courseRows.then((rows) => rows
      .filter(isActiveRow)
      .slice(0, 4)
      .map((course) => ({
        id: course.id,
        name: course.name,
        status: course.status,
        instructor: course.instructor_name,
        cohort: formatDashboardCohort(course.cohort),
        webinarDate: formatDashboardWebinarDate(course.free_webinar_at),
        countdown: formatWebinarCountdown(course.free_webinar_at ?? "", today),
      }))).catch(() => null),
    wbs: Promise.all([courseRows, loadOngoingWbsEntries(workspaceId)])
      .then(([rows, entries]) => homeWbs(rows, entries, today)).catch(() => null),
    schedules: loadSchedules(context, today).catch(() => null),
    leaves: loadDashboardLeaves(context, today).catch(() => null),
    externalMarketing: loadExternalMarketingProjects(workspaceId).then(activeExternalMarketingCourses).catch(() => null),
    businessTrips: loadBusinessTripDashboardSummary(workspaceId).catch(() => null),
  };
}
