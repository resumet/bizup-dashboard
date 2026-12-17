import { courseQuestions, calendarQuestion, matchesSubject } from "@/lib/dashboard/information-search";
import { formatDashboardCohort, formatDashboardWebinarDate } from "@/lib/dashboard/course-metadata";
import { formatCalendarTime } from "@/lib/shared-calendar/calendar";
import type { calendarContext } from "@/lib/shared-calendar/server";
import type { requireCourseDocumentMember } from "@/lib/course-documents/server";
import type { SearchHit } from "./model";
import { REQUEST_STATUSES } from "@/lib/youtube-management/model";

type Context = Awaited<ReturnType<typeof requireCourseDocumentMember>>;
type Calendar = Awaited<ReturnType<typeof calendarContext>>;

type QuestionContext = {
  matched_courses: Array<{ id: string; name: string; instructor_name: string; cohort: string | null;
    free_webinar_at: string | null; channels: Array<{ channel_name: string; request_status: keyof typeof REQUEST_STATUSES }> }>;
  matched_instructors: string[];
};

export async function searchQuestions(intents: ReturnType<typeof courseQuestions>, dates: ReturnType<typeof calendarQuestion>,
  context: QuestionContext, ctx: Context, calendar: Calendar): Promise<SearchHit[]> {
  if (dates) {
    const [{ loadCalendarEvents }, { loadCalendarSources }] = await Promise.all([
      import("@/lib/shared-calendar/server"), import("@/lib/shared-calendar/sources-server"),
    ]);
    const [events, { sources }] = await Promise.all([
      loadCalendarEvents(calendar.supabase, calendar.workspaceId, dates), loadCalendarSources(calendar, dates),
    ]);
    const entries = [
      ...events.map(e => ({ id: e.id, day: e.event_date, title: e.title, type: e.meeting_type.name, time: formatCalendarTime(e) })),
      ...sources.map(e => ({ id: e.id, day: e.event_date, title: e.title, type: "", time: e.time_label })),
    ].filter(e => !dates.keyword || matchesSubject(dates.keyword, e.title, e.type)).sort((a,b) => a.day.localeCompare(b.day));
    if (!entries.length) return [{ source_type: "schedule", source_id: dates.from, title: "팀 일정 열기",
      snippet: dates.from + " ~ " + dates.to + " · 일치하는 일정 없음", url: "/calendar?date=" + dates.from, score: 90 }];
    return entries.slice(0,12).map(e => ({ source_type: "schedule", source_id: e.id, title: e.title,
      snippet: e.day + " · " + e.time, url: "/calendar?date=" + e.day, score: 90 }));
  }
  if (!intents.length) return [];
  const { subject, cohort } = intents[0];
  const selection = context.matched_courses;
  const results: SearchHit[] = [];
  for (const { topic } of intents) {
    if (topic.kind === "instructor") {
      const { instructorIndex } = await import("@/lib/instructors/server");
      const directory = await instructorIndex(ctx);
      const people = directory.filter(person => (!cohort && matchesSubject(subject, person.name, person.courseName))
        || context.matched_instructors.includes(person.courseName)).slice(0,12);
      for (const person of people) results.push({ source_type: "teacher", source_id: person.id, score: 95, title: person.name + " · 강사 정보",
        snippet: person.courseName + " · 강의 " + person.count.toLocaleString("ko-KR") + "개", url: topic.href(person.id) });
      if (!people.length) {
        for (const c of selection) results.push({ source_type: "course", source_id: c.id, score: 90, title: c.instructor_name + " · 강의 기본 정보",
          snippet: [c.name, formatDashboardCohort(c.cohort)].join(" · "), url: "/services/course-operations/" + c.id });
      }
      continue;
    }
    for (const c of selection) {
      const detail = [c.instructor_name, formatDashboardCohort(c.cohort), formatDashboardWebinarDate(c.free_webinar_at),
        topic.kind === "youtube" && (c.channels.map(row => [row.channel_name, REQUEST_STATUSES[row.request_status]].filter(Boolean).join(" · ")).join(" / ") || "등록된 출연 채널 없음")].filter(Boolean).join(" · ");
      results.push({ source_type: "course_info", source_id: c.id + ":" + topic.label,
        title: c.name + " · " + topic.label, snippet: detail, url: topic.href(c.id), score: 95 });
    }
  }
  return results;
}
