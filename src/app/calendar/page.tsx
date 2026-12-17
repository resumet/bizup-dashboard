import { redirect } from "next/navigation";
import { SharedCalendar } from "@/components/shared-calendar/shared-calendar";
import { isDateKey, koreaToday, monthDays, uuidSchema } from "@/lib/shared-calendar/calendar";
import { CalendarError, calendarContext, loadCalendarCourses } from "@/lib/shared-calendar/server";
import { loadCalendarSnapshot } from "@/lib/shared-calendar/sync-server";
import { resolveCalendarSearchDetail } from "@/lib/shared-calendar/search-destination";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ courseId?: string; date?: string; event?: string }> }) {
  const context = await calendarContext().catch((error: unknown) => {
    if (error instanceof CalendarError && error.status === 401) redirect("/login");
    throw error;
  });
  const { courseId, date, event } = await searchParams;
  const today = koreaToday();
  const initialDate = isDateKey(date ?? "") ? date! : today;
  const days = monthDays(initialDate.slice(0, 7));
  const result = await Promise.all([
    loadCalendarSnapshot(context, { from: days[0], to: days[41] }),
    loadCalendarCourses(context.supabase, context.workspaceId),
  ]).then(([snapshot, courses]) => ({ ...snapshot, courses, error: "" }), () => ({ cursor: null, events: [], meetingTypes: [], courses: [], sources: [], sourcesWarning: "", error: "캘린더를 불러오지 못했습니다. 페이지를 새로고침해 주세요." }));
  const selectedCourse = uuidSchema.safeParse(courseId).success && result.courses.some((course) => course.id === courseId) ? courseId : undefined;
  const detail = resolveCalendarSearchDetail(event, initialDate, result.events, result.sources, result.courses);
  return <main className="flex h-dvh min-h-0 flex-col overflow-hidden">
    <div className="mx-auto flex min-h-0 w-full max-w-[1900px] flex-1 flex-col gap-2 overflow-hidden px-5 py-2 lg:px-8">
      <SharedCalendar key={`${context.workspaceId}:${context.user.id}:${initialDate}:${selectedCourse ?? ""}:${detail?.id ?? ""}`} initialDetail={detail} today={today} initialDate={initialDate} initialCursor={result.cursor} currentUserId={context.user.id} initialEvents={result.events} initialSources={result.sources} initialSourcesWarning={result.sourcesWarning} initialTypes={result.meetingTypes} courses={result.courses} initialError={result.error} initialCourseId={selectedCourse} isAdmin={context.isAdmin} />
    </div>
  </main>;
}
