import { courseQuestions, calendarQuestion, matchesSubject } from "@/lib/dashboard/information-search";
import { loadDashboardCourseRows } from "@/lib/dashboard/search-courses-server";
import { formatDashboardCohort, formatDashboardWebinarDate } from "@/lib/dashboard/course-metadata";
import { COURSE_STATUSES } from "@/lib/course-operations/course-status";
import { formatCalendarTime, koreaToday } from "@/lib/shared-calendar/calendar";
import type { calendarContext } from "@/lib/shared-calendar/server";
import type { requireCourseDocumentMember } from "@/lib/course-documents/server";
import type { SearchHit } from "./model";
import { REQUEST_STATUSES } from "@/lib/youtube-management/model";

type Context = Awaited<ReturnType<typeof requireCourseDocumentMember>>;
type Calendar = Awaited<ReturnType<typeof calendarContext>>;

export async function searchQuestions(query: string, ctx: Context, calendar: Calendar): Promise<SearchHit[]> {
  const dates = calendarQuestion(query, koreaToday());
  if (dates) {
    const { loadCalendarSnapshot } = await import("@/lib/shared-calendar/sync-server");
    const snapshot = await loadCalendarSnapshot(calendar, dates);
    const entries = [
      ...snapshot.events.map(e => ({ id: e.id, day: e.event_date, title: e.title, type: e.meeting_type.name, time: formatCalendarTime(e) })),
      ...snapshot.sources.map(e => ({ id: e.id, day: e.event_date, title: e.title, type: "", time: e.time_label })),
    ].filter(e => !dates.keyword || matchesSubject(dates.keyword, e.title, e.type)).sort((a,b) => a.day.localeCompare(b.day));
    if (!entries.length) return [{ source_type: "schedule", source_id: dates.from, title: "팀 일정 열기",
      snippet: dates.from + " ~ " + dates.to + " · 일치하는 일정 없음", url: "/calendar?date=" + dates.from, score: 90 }];
    return entries.slice(0,12).map(e => ({ source_type: "schedule", source_id: e.id, title: e.title,
      snippet: e.day + " · " + e.time, url: "/calendar?date=" + e.day, score: 90 }));
  }
  const intents = courseQuestions(query).filter(({ topic }) => !topic.column);
  if (!intents.length) return [];
  const { subject, cohort } = intents[0];
  const workspace = ctx.membership.workspace_id;
  const courses = await loadDashboardCourseRows(ctx.admin, workspace, COURSE_STATUSES);
  const matched = courses.filter(c => (!cohort || formatDashboardCohort(c.cohort) === cohort)
    && matchesSubject(subject, c.name, c.instructor_name, c.instructor_nickname));
  const selection = matched.slice(0, 12);
  const ids = selection.map(c => c.id);
  const channels = new Map<string, string[]>();
  if (ids.length && intents.some(({ topic }) => topic.kind === "youtube")) {
    const { data, error } = await ctx.admin.from("course_youtube_appearances")
      .select("course_id,channel_name,request_status,courses!inner(workspace_id)").eq("courses.workspace_id",workspace)
      .in("course_id",ids).order("sort_order").order("id");
    if (error) throw error;
    for (const row of data) {
      if (!row.channel_name) continue;
      const status = REQUEST_STATUSES[row.request_status as keyof typeof REQUEST_STATUSES];
      const names = channels.get(row.course_id) ?? [];
      names.push([row.channel_name, status].filter(Boolean).join(" · "));
      channels.set(row.course_id, names);
    }
  }
  const results: SearchHit[] = [];
  for (const { topic } of intents) {
    if (topic.kind === "instructor") {
      const { instructorIndex } = await import("@/lib/instructors/server");
      const directory = await instructorIndex(ctx);
      const people = directory.filter(person => (!cohort && matchesSubject(subject, person.name, person.courseName))
        || matched.some(c => c.instructor_name === person.courseName)).slice(0,12);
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
        topic.kind === "youtube" && (channels.get(c.id)?.join(" / ") || "등록된 출연 채널 없음")].filter(Boolean).join(" · ");
      results.push({ source_type: "course_info", source_id: c.id + ":" + topic.label,
        title: c.name + " · " + topic.label, snippet: detail, url: topic.href(c.id), score: 95 });
    }
  }
  return results;
}
