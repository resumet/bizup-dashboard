import { calendarContext, calendarFailure, calendarResponse, loadCalendarSearchResults, validateCalendarSearchQuery } from "@/lib/shared-calendar/server";

export async function POST(request: Request) {
  try {
    const context = await calendarContext();
    const body = await request.json().catch(() => null);
    const query = validateCalendarSearchQuery(typeof body?.q === "string" ? body.q : null);
    const results = await loadCalendarSearchResults(context.supabase, context.workspaceId, query);
    return calendarResponse({ results });
  } catch (error) { return calendarFailure(error); }
}
