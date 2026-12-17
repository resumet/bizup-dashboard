import { courseQuestions, type LinkColumn, calendarQuestion, matchesSubject, type InformationHit } from "@/lib/dashboard/information-search";
import { loadDashboardCourseRows } from "@/lib/dashboard/search-courses-server";
import { formatDashboardCohort, formatDashboardWebinarDate } from "@/lib/dashboard/course-metadata";
import { COURSE_STATUSES } from "@/lib/course-operations/course-status";
import { openableQuickLink } from "@/lib/course-operations/quick-links";
import { formatCalendarTime, koreaToday } from "@/lib/shared-calendar/calendar";
import { calendarContext, calendarResponse, CalendarError } from "@/lib/shared-calendar/server";
import { loadCalendarSnapshot } from "@/lib/shared-calendar/sync-server";
import { requireCourseDocumentMember } from "@/lib/course-documents/server";
import { instructorIndex } from "@/lib/instructors/server";
import { mediaError, privateHeaders } from "@/lib/youtube-management/server";
import { REQUEST_STATUSES } from "@/lib/youtube-management/model";

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    if (!query || query.length > 150) return calendarResponse({ message: "검색어는 1~150자로 입력해 주세요." }, 400);
    const dates = calendarQuestion(query, koreaToday());
    if (dates) {
      const context = await calendarContext();
      const snapshot = await loadCalendarSnapshot(context, dates);
      const entries = [
        ...snapshot.events.map(e => ({ day: e.event_date, title: e.title, type: e.meeting_type.name, time: formatCalendarTime(e) })),
        ...snapshot.sources.map(e => ({ day: e.event_date, title: e.title, type: "", time: e.time_label })),
      ].filter(e => !dates.keyword || matchesSubject(dates.keyword, e.title, e.type)).sort((a,b) => a.day.localeCompare(b.day));
      return calendarResponse({ results: entries.length ? entries.slice(0,12).map(e => ({ title: e.title, detail: e.day + " · " + e.time, href: "/calendar?date=" + e.day }))
        : [{ title: "팀 일정 열기", detail: dates.from + " ~ " + dates.to + " · 일치하는 일정 없음", href: "/calendar?date=" + dates.from }] });
    }
    const intents = courseQuestions(query);
    if (!intents.length) return calendarResponse({ results: [] });
    const { subject, cohort } = intents[0];
    const ctx = await requireCourseDocumentMember();
    const workspace = ctx.membership.workspace_id;
    const courses = await loadDashboardCourseRows(ctx.admin, workspace, COURSE_STATUSES);
    const matched = courses.filter(c => (!cohort || formatDashboardCohort(c.cohort) === cohort)
      && matchesSubject(subject, c.name, c.instructor_name, c.instructor_nickname));
    const selection = matched.slice(0, 12);
    const ids = selection.map(c => c.id);
    const columns = intents.flatMap(({ topic }) => topic.column ? [topic.column] : []);
    const links = new Map<string, Partial<Record<LinkColumn, string>>>();
    if (ids.length && columns.length) {
      const { data, error } = await ctx.admin.from("courses").select(["id", ...columns].join(","))
        .eq("workspace_id", workspace).in("id", ids).overrideTypes<Array<{ id: string } & Partial<Record<LinkColumn, string>>>>();
      if (error) throw error;
      for (const row of data) links.set(row.id, row);
    }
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
    const results: InformationHit[] = [];
    for (const { topic } of intents) {
      if (topic.kind === "instructor") {
        const directory = await instructorIndex(ctx);
        const people = directory.filter(person => (!cohort && matchesSubject(subject, person.name, person.courseName))
          || matched.some(c => c.instructor_name === person.courseName)).slice(0,12);
        for (const person of people) results.push({ title: person.name + " · 강사 정보",
          detail: person.courseName + " · 강의 " + person.count.toLocaleString("ko-KR") + "개", href: topic.href(person.id) });
        if (!people.length) {
          for (const c of selection) results.push({ title: c.instructor_name + " · 강의 기본 정보",
            detail: [c.name, formatDashboardCohort(c.cohort)].join(" · "), href: "/services/course-operations/" + c.id });
        }
        continue;
      }
      for (const c of selection) {
        const url = topic.column ? openableQuickLink(links.get(c.id)?.[topic.column]) : "";
        const detail = [c.instructor_name, formatDashboardCohort(c.cohort), formatDashboardWebinarDate(c.free_webinar_at),
          topic.column && !url && "링크 미등록", topic.kind === "youtube" && (channels.get(c.id)?.join(" / ") || "등록된 출연 채널 없음")].filter(Boolean).join(" · ");
        results.push({ title: c.name + " · " + topic.label, detail, href: topic.href(c.id), ...(url && { url }) });
      }
    }
    return Response.json({ results }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof CalendarError) return calendarResponse({ message: error.message }, error.status);
    return mediaError(error);
  }
}
