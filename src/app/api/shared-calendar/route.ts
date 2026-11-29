import { calendarContext, calendarFailure, calendarResponse, readCalendarBody, saveCalendarEvent, validateRange } from "@/lib/shared-calendar/server";
import { calendarLeaveOption } from "@/lib/shared-calendar/sources-server";
import { syncCalendar } from "@/lib/shared-calendar/sync-server";

export async function GET(request: Request) {
  try {
    const context = await calendarContext();
    const params = new URL(request.url).searchParams;
    const range = validateRange(params.get("from"), params.get("to"));
    const includeLeaves = calendarLeaveOption(params.get("includeLeaves"));
    return calendarResponse(await syncCalendar(context, range, includeLeaves, params.get("since")));
  } catch (error) { return calendarFailure(error); }
}

export async function POST(request: Request) {
  try {
    const context = await calendarContext();
    const event = await saveCalendarEvent(context, await readCalendarBody(request));
    return calendarResponse({ event }, 201);
  } catch (error) { return calendarFailure(error); }
}
