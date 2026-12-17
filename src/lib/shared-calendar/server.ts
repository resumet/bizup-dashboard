import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import "server-only";
import { normalizeDashboardSearchText } from "@/lib/dashboard/menu-search";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { hasAdminAccess } from "@/lib/admin/access";
import { isAccountDisabled } from "@/lib/admin/account-status";
import { resolveUserDisplayNames } from "@/lib/admin/user-names";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { eventSchema, formatCalendarTime, formatLocation, isDateKey, meetingTypeColorUpdateSchema, meetingTypeSchema, moveEventSchema, uuidSchema, versionSchema } from "./calendar";
import { webinarCalendarSource, type CalendarWebinar } from "./sources";
import type { CalendarCourse, CalendarEvent, CalendarPerson, CalendarSearchResult, MeetingType } from "./types";
import { bulkImportSchema } from "./bulk";

const EVENT_SELECT = "id,title,event_date,start_minutes,duration_minutes,meeting_type_id,course_id,notes,participant_ids,location_kind,location_text,time_tbd,version,meeting_type:shared_calendar_meeting_types!shared_calendar_events_meeting_type_id_workspace_id_fkey(id,name,code,color),course:courses(id,name,instructor_name,cohort)";
const headers = { "Cache-Control": "private, no-store" };

export class CalendarError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function calendarResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers });
}

export function calendarFailure(error: unknown) {
  if (error instanceof CalendarError) return calendarResponse({ message: error.message }, error.status);
  console.error("shared_calendar_request_failed", error instanceof Error ? error.message : "Unknown error");
  return calendarResponse({ message: "일정을 처리하지 못했습니다. 다시 시도해 주세요." }, 500);
}

function checkDatabase(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "23505") throw new CalendarError("이미 등록된 회의 항목입니다.", 409);
  if (error.code === "42501") throw new CalendarError("이 작업을 수행할 권한이 없습니다.", 403);
  if (error.code === "40001") throw new CalendarError("이미 처리된 일괄 입력 요청의 내용이 다릅니다. 내용을 다시 확인해 주세요.", 409);
  if (error.code === "23503" || error.code === "23514") throw new CalendarError("회의 종류, 강의, 참여자 또는 시간 조건을 확인해 주세요. 새 참여자는 같은 워크스페이스의 활성 사용자만 선택할 수 있습니다.");
  throw new Error(`Calendar database error: ${error.code ?? "UNKNOWN"}`);
}

export async function calendarContext(adminOnly = false) {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) throw new CalendarError("로그인이 필요합니다.", 401);
  const membership = await requireCourseOperationsMembership(user.id);
  const isAdmin = hasAdminAccess(user.email, membership.role);
  if (adminOnly && !isAdmin) throw new CalendarError("관리자만 회의 항목을 관리할 수 있습니다.", 403);
  return { supabase, user, workspaceId: membership.workspace_id as string, isAdmin };
}

export function validateRange(from: string | null, to: string | null) {
  if (!from || !to || !isDateKey(from) || !isDateKey(to) || from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 62) {
    throw new CalendarError("조회 기간은 올바른 날짜의 63일 이내로 지정해 주세요.");
  }
  return { from, to };
}

export function validateCalendarSearchQuery(value: string | null) {
  const query = value?.trim().replace(/\s+/gu, " ") ?? "";
  if (!query || query.length > 100) throw new CalendarError("검색어는 1~100자로 입력해 주세요.");
  return normalizeDashboardSearchText(query);
}

export async function loadMeetingTypes(supabase: SupabaseClient, workspaceId: string): Promise<MeetingType[]> {
  const { data, error } = await supabase.from("shared_calendar_meeting_types").select("id,name,code,color").eq("workspace_id", workspaceId).order("created_at").order("name");
  checkDatabase(error);
  return data ?? [];
}

export async function loadCalendarEvents(supabase: SupabaseClient, workspaceId: string, options: { from?: string; to?: string; courseId?: string; ids?: string[]; courseIds?: string[] }): Promise<CalendarEvent[]> {
  const rows: CalendarEvent[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = supabase.from("shared_calendar_events").select(EVENT_SELECT).eq("workspace_id", workspaceId);
    if (options.from) query = query.gte("event_date", options.from);
    if (options.to) query = query.lte("event_date", options.to);
    if (options.courseId) query = query.eq("course_id", options.courseId);
    if (options.ids) query = query.in("id", options.ids);
    if (options.courseIds) query = query.in("course_id", options.courseIds);
    const { data, error } = await query.order("event_date").order("start_minutes").order("id").range(offset, offset + 499);
    checkDatabase(error);
    const page = (data ?? []) as unknown as CalendarEvent[];
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

export async function loadCalendarCourses(supabase: SupabaseClient, workspaceId: string): Promise<CalendarCourse[]> {
  const rows: CalendarCourse[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("courses").select("id,name,status,instructor_name,cohort,free_webinar_at").eq("workspace_id", workspaceId).order("name").order("id").range(offset, offset + 499);
    checkDatabase(error);
    rows.push(...(data ?? []));
    if (!data || data.length < 500) {
      const courseIds = rows.map((course) => course.id);
      if (!courseIds.length) return rows;
      const { data: wbsRows, error: wbsError } = await supabase.from("course_wbs").select("course_id,items").eq("workspace_id", workspaceId).in("course_id", courseIds);
      if (wbsError && !["PGRST205", "42P01"].includes(wbsError.code)) throw wbsError;
      const dates = new Map<string, { date: string; title: string }[]>();
      for (const row of wbsRows ?? []) {
        const items = Array.isArray(row.items) ? row.items : [];
        const important = items.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const value = item as Record<string, unknown>;
          const title = typeof value.title === "string" ? value.title.trim() : "";
          const dateValues = [value.startDate, value.dueDate].filter((date): date is string => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(date));
          return title ? dateValues.map((date) => ({ date, title })) : [];
        });
        dates.set(row.course_id, important);
      }
      return sortByNearestWebinar(rows.map((course) => ({ ...course, wbsImportantDates: dates.get(course.id) ?? [] })));
    }
  }
}

function includesCalendarSearchText(values: Array<string | null | undefined>, query: string) {
  return values.some((value) => value && normalizeDashboardSearchText(value).includes(query));
}

export async function loadCalendarSearchResults(supabase: SupabaseClient, workspaceId: string, query: string): Promise<CalendarSearchResult[]> {
  const [events, webinars] = await Promise.all([
    loadCalendarEvents(supabase, workspaceId, {}),
    (async () => {
      const rows: CalendarWebinar[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from("courses").select("id,name,instructor_name,cohort,free_webinar_at,status")
          .eq("workspace_id", workspaceId).not("status", "in", "(on_hold,canceled)")
          .order("free_webinar_at").order("id").range(offset, offset + 499);
        checkDatabase(error);
        rows.push(...(data ?? []) as CalendarWebinar[]);
        if (!data || data.length < 500) return sortByNearestWebinar(rows);
      }
    })(),
  ]);
  const eventResults = events.flatMap((event): CalendarSearchResult[] => includesCalendarSearchText([
    event.title, event.notes, event.meeting_type.name, event.course?.name, event.course?.instructor_name, event.course?.cohort,
  ], query) ? [{
    id: event.id, source: "event", title: event.title, event_date: event.event_date,
    time_label: formatCalendarTime(event), detail_label: event.meeting_type.name,
    location_label: formatLocation(event.location_kind, event.location_text), notes: event.notes, course: event.course,
  }] : []);
  const webinarResults = webinars.flatMap((course): CalendarSearchResult[] => {
    const event = webinarCalendarSource(course);
    if (!event || !includesCalendarSearchText([course.name, course.instructor_name, course.cohort], query)) return [];
    return [{ id: event.id, source: event.source, title: event.title, event_date: event.event_date, time_label: event.time_label, detail_label: "웨비나", course, href: event.href }];
  });
  return [...eventResults, ...webinarResults].sort((left, right) => right.event_date.localeCompare(left.event_date) || left.title.localeCompare(right.title, "ko")).slice(0, 100);
}

// Called only after calendarContext verifies the caller's workspace membership.
// No emails, Auth metadata, or service credentials leave this server module.
export async function loadCalendarPeople(workspaceId: string): Promise<CalendarPerson[]> {
  const admin = createAdminClient();
  const memberIds = new Set<string>();
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await admin.from("workspace_members").select("user_id").eq("workspace_id", workspaceId).order("user_id").range(offset, offset + 499);
    if (error) throw new Error("Calendar participant membership lookup failed");
    for (const member of data ?? []) memberIds.add(member.user_id);
    if (!data || data.length < 500) break;
  }
  const users: User[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error("Calendar participant directory lookup failed");
    users.push(...data.users.filter((user) => memberIds.has(user.id)));
    if (data.users.length < 1000) break;
  }
  const names = resolveUserDisplayNames(users.map((user) => ({ id: user.id, email: user.email, createdAt: user.created_at, metadata: user.user_metadata })));
  return users.map((user) => ({ id: user.id, name: names.get(user.id)!, active: Boolean(user.email_confirmed_at) && !isAccountDisabled(user) })).sort((a, b) => a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id));
}

export async function readCalendarBody(request: Request) {
  // Cookie-authenticated mutations must come from the same application origin.
  const origin = request.headers.get("origin");
  if (origin) {
    const host = request.headers.get("x-forwarded-host")?.split(",")[0].trim() || request.headers.get("host") || new URL(request.url).host;
    let allowed = false;
    try { const source = new URL(origin); allowed = ["http:", "https:"].includes(source.protocol) && source.host === host; } catch { /* Opaque/malformed origins are rejected. */ }
    if (!allowed) throw new CalendarError("다른 사이트에서 보낸 요청은 허용하지 않습니다.", 403);
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new CalendarError("JSON 요청이 필요합니다.");
  try { return await request.json() as unknown; }
  catch { throw new CalendarError("요청 본문이 올바르지 않습니다."); }
}

export function parseVersion(body: unknown) {
  const parsed = versionSchema.safeParse(body);
  if (!parsed.success) throw new CalendarError("일정 버전이 올바르지 않습니다. 새로고침해 주세요.");
  return parsed.data.version;
}

export async function saveCalendarEvent(context: Awaited<ReturnType<typeof calendarContext>>, body: unknown, eventId?: string) {
  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) throw new CalendarError(parsed.error.issues[0].message);
  const input = parsed.data;
  const { supabase, workspaceId, user } = context;
  const { data: type, error: typeError } = await supabase.from("shared_calendar_meeting_types").select("id,code").eq("workspace_id", workspaceId).eq("id", input.meetingTypeId).maybeSingle();
  checkDatabase(typeError);
  if (!type) throw new CalendarError("회의 종류를 찾을 수 없습니다.");
  if (input.courseId) {
    if (type.code !== "instructor_zoom" && type.code !== "youtube_filming") throw new CalendarError("강사 줌미팅 또는 유튜브 촬영에만 강의를 연결할 수 있습니다.");
    const { data: course, error } = await supabase.from("courses").select("id").eq("workspace_id", workspaceId).eq("id", input.courseId).maybeSingle();
    checkDatabase(error);
    if (!course) throw new CalendarError("연결할 강의를 찾을 수 없습니다.");
  }
  // Old, already-open clients may omit participants: preserve them on updates.
  const hasField = (name: string) => !eventId || Object.hasOwn(body as object, name);
  if (eventId && hasField("locationKind") !== hasField("locationText")) throw new CalendarError("장소 선택과 장소 텍스트를 함께 전송해 주세요.");
  const row = { title: input.title, event_date: input.eventDate, start_minutes: input.startMinutes, duration_minutes: input.durationMinutes, meeting_type_id: input.meetingTypeId, course_id: input.courseId, notes: input.notes,
    ...(hasField("participantIds") ? { participant_ids: input.participantIds } : {}),
    ...(hasField("locationKind") ? { location_kind: input.locationKind, location_text: input.locationText } : {}),
    ...(hasField("timeTbd") ? { time_tbd: input.timeTbd } : {}) };
  const query = eventId
    ? supabase.from("shared_calendar_events").update(row).eq("id", eventId).eq("workspace_id", workspaceId).eq("version", parseVersion(body))
    : supabase.from("shared_calendar_events").insert({ ...row, workspace_id: workspaceId, created_by: user.id });
  const { data, error } = await query.select(EVENT_SELECT).maybeSingle();
  checkDatabase(error);
  if (!data) throw new CalendarError("일정이 변경되었거나 삭제되었습니다. 새로고침 후 다시 시도해 주세요.", 409);
  return data as unknown as CalendarEvent;
}

export async function moveCalendarEvent(context: Awaited<ReturnType<typeof calendarContext>>, eventId: string, body: unknown) {
  const parsed = moveEventSchema.safeParse(body);
  if (!parsed.success) throw new CalendarError("이동할 날짜와 일정 버전을 확인해 주세요.");
  const { data, error } = await context.supabase.from("shared_calendar_events").update({ event_date: parsed.data.eventDate }).eq("workspace_id", context.workspaceId).eq("id", eventId).eq("version", parsed.data.version).select(EVENT_SELECT).maybeSingle();
  checkDatabase(error);
  if (!data) throw new CalendarError("일정이 변경되었거나 삭제되었습니다. 새로고침 후 다시 이동해 주세요.", 409);
  return data as unknown as CalendarEvent;
}

export function validateEventId(id: string) {
  if (!uuidSchema.safeParse(id).success) throw new CalendarError("일정 주소가 올바르지 않습니다.");
}

export async function deleteCalendarEvent(context: Awaited<ReturnType<typeof calendarContext>>, eventId: string, body: unknown) {
  const { data, error } = await context.supabase.from("shared_calendar_events").delete().eq("workspace_id", context.workspaceId).eq("id", eventId).eq("version", parseVersion(body)).select("id").maybeSingle();
  checkDatabase(error);
  if (!data) throw new CalendarError("일정이 변경되었거나 삭제되었습니다. 새로고침 후 다시 시도해 주세요.", 409);
}

export async function addMeetingType(context: Awaited<ReturnType<typeof calendarContext>>, body: unknown) {
  if (!context.isAdmin) throw new CalendarError("관리자만 회의 항목을 추가할 수 있습니다.", 403);
  const parsed = meetingTypeSchema.safeParse(body);
  if (!parsed.success) throw new CalendarError(parsed.error.issues[0].message);
  const { data, error } = await context.supabase.from("shared_calendar_meeting_types").insert({ workspace_id: context.workspaceId, ...parsed.data }).select("id,name,code,color").single();
  checkDatabase(error);
  return data as MeetingType;
}

export async function updateMeetingTypeColor(context: Awaited<ReturnType<typeof calendarContext>>, body: unknown) {
  if (!context.isAdmin) throw new CalendarError("관리자만 회의 항목 색상을 변경할 수 있습니다.", 403);
  const parsed = meetingTypeColorUpdateSchema.safeParse(body);
  if (!parsed.success) throw new CalendarError(parsed.error.issues[0].message);
  const { data, error } = await context.supabase.from("shared_calendar_meeting_types")
    .update({ color: parsed.data.color }).eq("workspace_id", context.workspaceId)
    .eq("id", parsed.data.id).select("id,name,code,color").maybeSingle();
  checkDatabase(error);
  if (!data) throw new CalendarError("회의 항목을 찾을 수 없습니다.", 404);
  return data as MeetingType;
}

export async function importCalendarEvents(context: Awaited<ReturnType<typeof calendarContext>>, body: unknown) {
  const parsed = bulkImportSchema.safeParse(body);
  if (!parsed.success) throw new CalendarError(`일괄 입력을 확인해 주세요: ${parsed.error.issues[0].message}`);
  const input = parsed.data;
  if (input.createMissingTypes && !context.isAdmin) throw new CalendarError("관리자만 새로운 구분을 추가할 수 있습니다.", 403);
  if (input.events.some((event) => event.newMeetingTypeName) && !input.createMissingTypes) throw new CalendarError("새 구분 추가를 확인하거나 기존 회의 종류를 선택해 주세요.");
  const { data, error } = await context.supabase.rpc("shared_calendar_import", { p_workspace_id: context.workspaceId, p_request_id: input.requestId, p_events: input.events, p_create_types: input.createMissingTypes });
  checkDatabase(error);
  const ids = data?.eventIds as string[] | undefined;
  if (!ids || !Array.isArray(ids)) throw new Error("Calendar import returned invalid IDs");
  const [saved, meetingTypes] = await Promise.all([
    context.supabase.from("shared_calendar_events").select(EVENT_SELECT).eq("workspace_id", context.workspaceId).in("id", ids).order("event_date").order("start_minutes"),
    loadMeetingTypes(context.supabase, context.workspaceId),
  ]);
  checkDatabase(saved.error);
  return { events: (saved.data ?? []) as unknown as CalendarEvent[], meetingTypes, alreadyImported: Boolean(data.alreadyImported), count: ids.length };
}
