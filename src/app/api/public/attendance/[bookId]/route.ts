import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { attendanceSession, beginAttendance, clearSession } from "@/lib/course-attendance/oauth";
import { attendanceOrigin, kakaoSettings, publicBook } from "@/lib/course-attendance/public";

type Context = { params: Promise<{ bookId: string }> };
function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(_request: NextRequest, { params }: Context) {
  const book = await publicBook((await params).bookId);
  return book ? json(book) : json({ result: "closed" }, 404);
}
export async function POST(request: NextRequest, { params }: Context) {
  const { bookId } = await params;
  if (request.headers.get("origin") !== attendanceOrigin()) return json({ result: "forbidden" }, 403);
  if (!z.uuid().safeParse(bookId).success) return json({ result: "closed" }, 404);
  if (request.nextUrl.searchParams.get("action") === "login") {
    if (!(await publicBook(bookId))) return json({ result: "closed" }, 404);
    const { key } = kakaoSettings();
    return key ? beginAttendance(bookId, key) : json({ result: "unavailable" }, 503);
  }
  const session = attendanceSession(request, bookId);
  if (!session) return json({ result: "expired" }, 401);
  const body = z.object({ code: z.string().regex(/^[0-9]{6}$/) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ result: "invalid" }, 400);
  const { data, error } = await createAdminClient().rpc("record_course_attendance", {
    p_book_id: bookId, p_code: body.data.code, p_kakao_id: session.id, p_name: session.name,
    p_phone: session.phone, p_email: session.email,
  });
  if (error) return json({ result: "failed" }, 500);
  if (data === "limited") return json({ result: data }, 429);
  if (data === "invalid") return json({ result: data }, 400);
  if (data === "closed") return json({ result: data }, 404);
  if (data !== "recorded" && data !== "duplicate") return json({ result: "failed" }, 500);
  const response = json({ result: data });
  clearSession(response, bookId);
  return response;
}
