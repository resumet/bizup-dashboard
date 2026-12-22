import "server-only";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { calendarEvent, surveyLecture } from "./survey-kakao";
import { createAdminClient } from "@/lib/supabase/admin";

export const calendarPath = "/api/survey/calendar";
const cookie = "survey_calendar";
const intent = z.object({ tokenId: z.uuid(), submissionId: z.uuid(), state: z.uuid(), start: z.string(), expires: z.number() });

function config() {
  return { key: process.env.COURSE_AD_KAKAO_REST_KEY?.trim(), secret: process.env.COURSE_AD_KAKAO_CLIENT_SECRET?.trim() };
}
export function calendarConfigured() {
  const { key, secret } = config();
  return !!(key && secret);
}
function sign(payload: string) {
  return createHmac("sha256", config().secret!).update("survey-calendar:" + payload).digest("base64url");
}
async function submittedLecture(token: string, submissionId: string) {
  const db = createAdminClient();
  const { data } = await db.from("course_chat_answers")
    .select("course_chat_surveys!inner(courses!inner(name,free_webinar_at,landing_page_link,landing_page_qr_link,pre_question_form_link))")
    .eq("survey_token", token).eq("submission_id", submissionId).maybeSingle();
  const survey = Array.isArray(data?.course_chat_surveys) ? data.course_chat_surveys[0] : data?.course_chat_surveys;
  const course = Array.isArray(survey?.courses) ? survey.courses[0] : survey?.courses;
  return course?.pre_question_form_link?.endsWith("/survey/" + token) ? surveyLecture(course) : null;
}

export function readCalendarResult(value: string | undefined) {
  if (!value || !calendarConfigured()) return null;
  const [submissionId, status, mac] = value.split(".");
  if (!mac || !z.uuid().safeParse(submissionId).success || sign(submissionId + "." + status) !== mac) return null;
  return { submissionId, status };
}

function finish(request: NextRequest, tokenId: string, submissionId: string, status: string) {
  const page = new URL("/survey/" + tokenId, request.url);
  page.searchParams.set("calendar", "return");
  const res = NextResponse.redirect(page, 303);
  const value = submissionId + "." + status;
  res.cookies.set("survey_calendar_result", value + "." + sign(value), {
    path: page.pathname, httpOnly: true, sameSite: "lax", secure: page.protocol === "https:", maxAge: 600,
  });
  res.cookies.set(cookie, "", { path: calendarPath, maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

export async function beginCalendar(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin || !calendarConfigured()) return new Response(null, { status: 403 });
  const body = await request.formData();
  const tokenId = z.uuid().safeParse(body.get("tokenId"));
  if (!tokenId.success) return new Response(null, { status: 400 });
  const submissionId = body.get("submissionId");
  if (typeof submissionId !== "string" || !z.uuid().safeParse(submissionId).success) return new Response(null, { status: 400 });
  const lecture = await submittedLecture(tokenId.data, submissionId);
  if (!lecture) return finish(request, tokenId.data, submissionId, "expired");
  if (!calendarEvent(lecture)) return finish(request, tokenId.data, submissionId, "failed");
  const state = randomUUID();
  const payload = Buffer.from(JSON.stringify({ tokenId: tokenId.data, submissionId, state, start: lecture.start, expires: Date.now() + 600000 })).toString("base64url");
  const url = new URL("https://kauth.kakao.com/oauth/authorize");
  url.search = new URLSearchParams({ client_id: config().key!, redirect_uri: request.nextUrl.origin + calendarPath,
    response_type: "code", scope: "talk_calendar", state }).toString();
  const response = NextResponse.redirect(url, 303);
  response.cookies.set(cookie, payload + "." + sign(payload), { httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: calendarPath, maxAge: 600 });
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function completeCalendar(request: NextRequest) {
  const [payload, mac] = (request.cookies.get(cookie)?.value || "").split(".");
  const invalid = () => new Response("요청이 만료되었습니다. 답안지에서 다시 시도해 주세요.", { status: 400 });
  if (!payload || !mac || !calendarConfigured()) return invalid();
  const expected = Buffer.from(sign(payload));
  if (Buffer.byteLength(mac) !== expected.length || !timingSafeEqual(Buffer.from(mac), expected)) return invalid();
  const parsed = intent.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString()));
  if (!parsed.success || parsed.data.expires < Date.now() || parsed.data.state !== request.nextUrl.searchParams.get("state")) return invalid();
  const { tokenId, submissionId, start } = parsed.data;
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return finish(request, tokenId, submissionId, "cancelled");
  try {
    const lecture = await submittedLecture(tokenId, submissionId);
    if (!lecture || lecture.start !== start) return finish(request, tokenId, submissionId, "failed");
    const event = calendarEvent(lecture);
    if (!event) return finish(request, tokenId, submissionId, "failed");
    const { key, secret } = config();
    const options = { method: "POST", cache: "no-store", redirect: "error" } as const;
    const token = await fetch("https://kauth.kakao.com/oauth/token", { ...options, signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ grant_type: "authorization_code", client_id: key!, client_secret: secret!,
        redirect_uri: request.nextUrl.origin + calendarPath, code }) });
    const bearer = token.ok && (await token.json()).access_token;
    if (!bearer) return finish(request, tokenId, submissionId, "failed");
    const result = await fetch("https://kapi.kakao.com/v2/api/calendar/create/event", { ...options, signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + bearer }, body: new URLSearchParams({ event: JSON.stringify(event) }) });
    return finish(request, tokenId, submissionId, result.ok && (await result.json()).event_id ? "added" : "failed");
  } catch { return finish(request, tokenId, submissionId, "failed"); }
}
