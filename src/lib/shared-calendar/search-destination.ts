import { formatCalendarTime, formatLocation, isDateKey, uuidSchema } from "./calendar";
import type { CalendarCourse, CalendarEvent, CalendarSearchResult, CalendarSourceEvent } from "./types";

export function calendarResultUrl(sourceId: string, url: string) {
  const match = /^\/calendar\?date=(\d{4}-\d{2}-\d{2})$/u.exec(url);
  const id = sourceId.replace(/^(?:webinar|external-marketing-creative):/u, "");
  if (!match || !isDateKey(match[1]) || !uuidSchema.safeParse(id).success) return url;
  return url + "&event=" + encodeURIComponent(sourceId);
}

export function calendarEventDetail(event: CalendarEvent): CalendarSearchResult {
  return {
    id: event.id, source: "event", title: event.title, event_date: event.event_date,
    time_label: formatCalendarTime(event), detail_label: event.meeting_type.name,
    location_label: formatLocation(event.location_kind, event.location_text), notes: event.notes, course: event.course,
  };
}

export function resolveCalendarSearchDetail(id: string | undefined, date: string, events: CalendarEvent[],
  sources: CalendarSourceEvent[], courses: CalendarCourse[]): CalendarSearchResult | null {
  if (!id) return null;
  const event = events.find(item => item.id === id && item.event_date === date);
  if (event) return calendarEventDetail(event);
  const source = sources.find(item => item.id === id && item.event_date === date);
  if (!source || source.source === "leave") return null;
  return {
    id: source.id, source: source.source, title: source.title, event_date: source.event_date,
    time_label: source.time_label, detail_label: source.source === "webinar" ? "웨비나" : "외부광고 소재전달",
    course: courses.find(course => course.id === source.course_id), href: source.href,
  };
}
