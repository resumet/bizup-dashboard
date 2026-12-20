import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { callbackPath, fetchKakaoAccount } from "@/lib/course-ad-landings/oauth";
import { applicantEmailKey, applicantPhoneKey } from "@/lib/free-students/unpaid";
import { attendanceApi, attendancePath } from "./model";
import { attendanceOrigin, kakaoSettings, publicBook } from "./public";

const sessionName = "attendance_session";
const sessionSeconds = 900;
const sessionSchema = z.object({
  book: z.uuid(), expires: z.number(), id: z.string().regex(/^[0-9]+$/),
  name: z.string().trim().min(1).max(200), phone: z.string().min(8), email: z.string().min(3).max(320),
});
function sessionKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("출석 인증 설정이 필요합니다.");
  return createHash("sha256").update("attendance-session-v1:" + secret).digest();
}
function seal(profile: z.infer<typeof sessionSchema>) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sessionKey(), iv);
  return Buffer.concat([iv, cipher.update(JSON.stringify(profile)), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}
export function attendanceSession(request: NextRequest, book: string) {
  const cookie = request.cookies.get(sessionName)?.value;
  if (!cookie) return null;
  try {
    const raw = Buffer.from(cookie, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", sessionKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(-16));
    const value = Buffer.concat([decipher.update(raw.subarray(12, -16)), decipher.final()]);
    const session = sessionSchema.parse(JSON.parse(value.toString()));
    return session.book === book && session.expires > Date.now() ? session : null;
  } catch { return null; }
}
function options(path: string, maxAge: number) {
  return { path, maxAge, httpOnly: true, sameSite: "lax" as const, secure: attendanceOrigin().startsWith("https:") };
}
function redirect(url: URL) {
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
export function clearSession(response: NextResponse, book: string) {
  response.cookies.set(sessionName, "", options(attendanceApi(book), 0));
}
export function beginAttendance(book: string, key: string) {
  const state = ["attendance", book, randomBytes(32).toString("base64url")].join(".");
  const url = new URL("https://kauth.kakao.com/oauth/authorize");
  url.search = new URLSearchParams({ client_id: key, redirect_uri: attendanceOrigin() + callbackPath,
    response_type: "code", scope: "name,phone_number,account_email", state }).toString();
  const response = redirect(url);
  response.cookies.set("attendance_state_" + book, state, options(callbackPath, 600));
  clearSession(response, book);
  return response;
}
export async function attendanceCallback(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const state = query.get("state") || "";
  const book = state.split(".")[1];
  const stateName = "attendance_state_" + book;
  if (!z.uuid().safeParse(book).success || request.cookies.get(stateName)?.value !== state) {
    return new Response("인증 시간이 만료되었습니다. 출석 링크를 다시 열어 주세요.", { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const origin = attendanceOrigin();
  function finish(result: string) {
    const response = redirect(new URL(attendancePath(book) + "?step=" + result, origin));
    response.cookies.set(stateName, "", options(callbackPath, 0));
    return response;
  }
  const code = query.get("code");
  if (!code || query.has("error")) return finish("cancelled");
  try {
    const { key, secret } = kakaoSettings();
    if (!key || !(await publicBook(book))) return finish("failed");
    const { id, account } = await fetchKakaoAccount(code, origin, key, secret);
    const profile = sessionSchema.safeParse({ book, expires: Date.now() + sessionSeconds * 1000,
      id: Number.isSafeInteger(id) ? String(id) : "", name: account?.name,
      phone: applicantPhoneKey(account?.phone_number), email: applicantEmailKey(account?.email) });
    if (!profile.success || account?.is_email_valid === false) return finish("missing");
    const response = finish("code");
    response.cookies.set(sessionName, seal(profile.data), options(attendanceApi(book), sessionSeconds));
    return response;
  } catch { return finish("failed"); }
}
