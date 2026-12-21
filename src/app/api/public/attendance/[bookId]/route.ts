import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { attendanceGiftUrl, attendanceOrigin, publicBook } from "@/lib/course-attendance/public";
import { defaultDesign } from "@/lib/course-attendance/model";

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
  const body = z.object({
    name: z.string().trim().min(1).max(80),
    phone: z.string().regex(/^010-[0-9]{4}-[0-9]{4}$/),
    consent: z.literal(true),
  }).safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ result: "invalid" }, 400);
  const { data, error } = await createAdminClient().rpc("check_in_course", {
    p_book_id: bookId, p_name: body.data.name, p_phone: body.data.phone, p_consent: body.data.consent,
  });
  if (error || !data) return json({ result: "failed" }, 500);
  if (data.result === "closed") return json(data, 404);
  if (data.result !== "recorded") return json(data, 400);
  const page = data.complete ?? defaultDesign().complete;
  const giftUrl = await attendanceGiftUrl(bookId).catch(() => "");
  return json({ result: "recorded", giftUrl, complete: {
    title: page.title, content: page.content, background: page.background, gifts: page.gifts, imageUrl: page.imageUrl ?? "",
  } });
}
