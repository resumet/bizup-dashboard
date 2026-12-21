import { isKoreaDateOnly, toKoreaDate, toKoreaTime } from "@/lib/course-operations/schedule";
import { externalMarketingMilestoneDate } from "@/lib/external-marketing/wbs";
import { isDateKey } from "./calendar";
import type { CalendarCourse, CalendarPerson, CalendarSourceEvent } from "./types";
import type { HrLeaveUnit } from "@/lib/hr-leave/types";

export type CalendarWebinar = CalendarCourse & {
  free_webinar_at: string | null;
  status?: string | null;
};
export type CalendarLeave = { id: string; user_id: string; leave_date: string; unit: HrLeaveUnit; status: string };
export type CalendarExternalMarketingProject = {
  dashboard_id: string;
  course_name: string;
  instructor_name: string;
  cohort: string;
  webinar_date: string | null;
};

function webinarDate(course: CalendarCourse) {
  if (course.status === "on_hold" || course.status === "canceled" || !course.free_webinar_at) return null;
  const date = toKoreaDate(course.free_webinar_at);
  return isDateKey(date) ? date : null;
}

export function webinarsByDate(courses: readonly CalendarCourse[]) {
  const dates = new Map<string, CalendarCourse[]>();
  for (const course of courses) {
    const date = webinarDate(course);
    if (!date) continue;
    const group = dates.get(date);
    if (group) group.push(course);
    else dates.set(date, [course]);
  }
  return dates;
}

export function webinarCalendarSource(course: CalendarWebinar): CalendarSourceEvent | null {
  const date = webinarDate(course);
  if (!date || !course.free_webinar_at) return null;
  const time = toKoreaTime(course.free_webinar_at);
  const timeUnknown = isKoreaDateOnly(course.free_webinar_at);
  const [hour, minute] = time.split(":").map(Number);
  return {
    id: `webinar:${course.id}`, source: "webinar",
    title: `웨비나 · ${course.name} · ${course.instructor_name}${course.cohort ? ` · ${course.cohort}` : ""}`,
    event_date: date, start_minutes: timeUnknown ? 1440 : hour * 60 + minute,
    time_label: timeUnknown ? "시간 미정" : time,
    href: `/services/course-operations/${course.id}`,
    course_id: course.id,
  };
}

export function externalMarketingCreativeCalendarSource(project: CalendarExternalMarketingProject): CalendarSourceEvent | null {
  const eventDate = externalMarketingMilestoneDate(project.webinar_date ?? "", "creative");
  if (!isDateKey(eventDate)) return null;
  const detail = [project.course_name || "강의명 미입력", project.instructor_name, project.cohort].filter(Boolean).join(" · ");
  return {
    id: `external-marketing-creative:${project.dashboard_id}`,
    source: "external_marketing_creative",
    title: `외부광고 소재전달 · ${detail}`,
    event_date: eventDate,
    start_minutes: 0,
    time_label: "종일",
    href: `/services/external-marketing/${project.dashboard_id}`,
  };
}

export function leaveCalendarSources(requests: CalendarLeave[], people: CalendarPerson[]): CalendarSourceEvent[] {
  const activePeople = new Map(people.filter((person) => person.active).map((person) => [person.id, person.name]));
  const labels = { full: "종일 휴가", am: "오전 반차", pm: "오후 반차" };
  return requests.flatMap((request) => {
    const name = activePeople.get(request.user_id);
    if (!name || request.status !== "approved" || !isDateKey(request.leave_date) || !Object.hasOwn(labels, request.unit)) return [];
    return [{ id: `leave:${request.id}`, source: "leave" as const, title: `${name} · ${labels[request.unit]}`,
      event_date: request.leave_date, start_minutes: request.unit === "pm" ? 720 : 0,
      time_label: labels[request.unit], href: `/hr/leave?year=${request.leave_date.slice(0, 4)}` }];
  });
}
