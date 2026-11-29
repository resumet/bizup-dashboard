import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { calendarContext, loadCalendarEvents, loadMeetingTypes } from "./server";
import { loadCalendarExternalMarketingCreativeDates, loadCalendarLeaves, loadCalendarSources, loadCalendarWebinars } from "./sources-server";
import type { CalendarSnapshot, CalendarSyncResult } from "./types";

type Context = Awaited<ReturnType<typeof calendarContext>>;
type Range = { from: string; to: string };
type Change = { kind: "event" | "meeting_type" | "course" | "external" | "leave"; id: string | null };
type Feed = { revision: number; reset: boolean; changes: Change[]; leaveKey: string };

const leaveDenied = "직원 휴가를 보려면 활성 직원 권한이 필요합니다.";

function cursorScope(context: Context, range: Range, includeLeaves: boolean) {
  return [context.workspaceId, context.user.id, range.from, range.to, includeLeaves ? "leaves" : "events"].join("/");
}

function decodeCursor(cursor: string | null, scope: string) {
  if (!cursor) return null;
  const [view, rev, leaveKey, extra] = cursor.split(":");
  const revision = Number(rev);
  if (view !== scope || extra !== undefined || leaveKey === undefined || !/^\d+$/.test(rev) || !Number.isSafeInteger(revision)) return null;
  return { revision, leaveKey };
}

async function readChanges(context: Context, after: number | null, includeLeaves: boolean) {
  const { data, error } = await createAdminClient().rpc("shared_calendar_changes", {
    p_workspace_id: context.workspaceId, p_after: after, p_viewer_id: includeLeaves ? context.user.id : null,
  });
  if (error || !data) throw new Error(`Calendar change lookup failed: ${error?.code ?? "NO_DATA"}`);
  return data as Feed;
}

async function readSnapshot(context: Context, range: Range, includeLeaves: boolean, feed: Feed): Promise<CalendarSnapshot> {
  const allowedLeaves = includeLeaves && feed.leaveKey !== "denied";
  const [events, meetingTypes, sourceResult] = await Promise.all([
    loadCalendarEvents(context.supabase, context.workspaceId, range),
    loadMeetingTypes(context.supabase, context.workspaceId),
    loadCalendarSources(context, range, allowedLeaves),
  ]);
  // Retry partial source reads even when there has been no new database write.
  const cursor = sourceResult.sourcesWarning ? null : `${cursorScope(context, range, includeLeaves)}:${feed.revision}:${feed.leaveKey}`;
  const sourcesWarning = [sourceResult.sourcesWarning, includeLeaves && !allowedLeaves ? leaveDenied : ""].filter(Boolean).join(" ");
  return { kind: "full", cursor, events, meetingTypes, sources: sourceResult.sources, sourcesWarning };
}

export async function loadCalendarSnapshot(context: Context, range: Range, includeLeaves = false): Promise<CalendarSnapshot> {
  // Capture the watermark first. A write during the parallel reads is replayed
  // on the next sync, including deletes and moves out of the requested month.
  const feed = await readChanges(context, null, includeLeaves);
  return readSnapshot(context, range, includeLeaves, feed);
}

export async function syncCalendar(context: Context, range: Range, includeLeaves: boolean, since: string | null): Promise<CalendarSyncResult> {
  const scope = cursorScope(context, range, includeLeaves);
  const previous = decodeCursor(since, scope);
  if (!previous) return loadCalendarSnapshot(context, range, includeLeaves);
  const feed = await readChanges(context, previous.revision, includeLeaves);
  // Bound the size of the ID lists sent to PostgREST after a large import.
  if (feed.reset || feed.changes.length > 80) return readSnapshot(context, range, includeLeaves, feed);
  const ids = (kind: Change["kind"]) => feed.changes.flatMap(change => change.kind === kind && change.id ? [change.id] : []);
  const eventIds = ids("event");
  const courseIds = ids("course");
  const projectIds = ids("external");
  const rosterChanged = feed.leaveKey !== previous.leaveKey;
  const replaceLeaves = includeLeaves && (rosterChanged || (feed.leaveKey !== "denied" && feed.changes.some(change => change.kind === "leave")));
  const { workspaceId, supabase } = context;
  try {
    const [events, courseEvents, webinars, projects, leaves, meetingTypes] = await Promise.all([
      eventIds.length ? loadCalendarEvents(supabase, workspaceId, { ...range, ids: eventIds }) : [],
      courseIds.length ? loadCalendarEvents(supabase, workspaceId, { ...range, courseIds }) : [],
      courseIds.length ? loadCalendarWebinars(supabase, workspaceId, range, courseIds) : [],
      projectIds.length ? loadCalendarExternalMarketingCreativeDates(supabase, workspaceId, range, projectIds) : [],
      replaceLeaves && feed.leaveKey !== "denied" ? loadCalendarLeaves(context, range) : [],
      feed.changes.some(change => change.kind === "meeting_type") ? loadMeetingTypes(supabase, workspaceId) : undefined,
    ]);
    return {
      kind: "delta", cursor: `${scope}:${feed.revision}:${feed.leaveKey}`,
      events: [...new Map([...events, ...courseEvents].map(event => [event.id, event])).values()],
      removedEventIds: eventIds, sources: [...webinars, ...projects, ...leaves],
      removedSourceIds: [...courseIds.map(id => `webinar:${id}`), ...projectIds.map(id => `external-marketing-creative:${id}`)],
      ...(meetingTypes && { meetingTypes }), ...(replaceLeaves && { replaceLeaves: true }),
      ...(rosterChanged && { sourcesWarning: feed.leaveKey === "denied" ? leaveDenied : "" }),
    };
  } catch (error) {
    console.warn("shared_calendar_delta_retry", error instanceof Error ? error.name : "lookup_failed");
    return readSnapshot(context, range, includeLeaves, feed);
  }
}
