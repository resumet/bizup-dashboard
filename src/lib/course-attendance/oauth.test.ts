import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest, NextResponse } from "next/server";
import { GET as callback } from "@/app/api/kakao/callback/route";
import { GET, POST } from "@/app/api/public/attendance/[bookId]/route";
import { attendanceApi } from "./model";
import { attendanceSession } from "./oauth";

test("카카오 인증은 해당 회차에서만 유효하며 입력값으로 인증된 연락처를 바꿀 수 없다", async t => {
  const origin = "https://bizupclass.net";
  const bookId = "9fb7bdcd-0681-4a8f-a017-e127bc747908";
  const env = { ATTENDANCE_PUBLIC_ORIGIN: origin, ATTENDANCE_KAKAO_REST_KEY: "test",
    ATTENDANCE_KAKAO_CLIENT_SECRET: "", NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-only" };
  for (const [name, value] of Object.entries(env)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
  }
  const recorded: unknown[] = [];
  let email = "";
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.pathname === "/rest/v1/course_attendance_books") {
      assert.equal(url.searchParams.get("published"), "eq.true");
      assert.equal(url.searchParams.get("id"), "eq." + bookId);
      return Response.json([{ round: 1, notice: "공지", courses: { name: "강의", cohort: "2" } }]);
    }
    if (url.pathname === "/oauth/token") {
      assert.equal(new URLSearchParams(String(init?.body)).has("client_secret"), false);
      return Response.json({ access_token: "test" });
    }
    if (url.pathname === "/v2/user/me") return Response.json({ id: 123, kakao_account: { name: "홍길동", phone_number: "+82 10-1234-5678", email } });
    if (url.pathname === "/rest/v1/rpc/record_course_attendance") {
      recorded.push(JSON.parse(String(init?.body)));
      return Response.json("recorded");
    }
    throw new Error("예상하지 못한 요청");
  });
  const context = { params: Promise.resolve({ bookId }) };
  const url = origin + attendanceApi(bookId);
  const post = (suffix: string, cookie = "", source = origin) => POST(new NextRequest(url + suffix, {
    method: "POST", headers: { origin: source, cookie, "content-type": "application/json" },
    body: JSON.stringify({ code: "000001", name: "변경", id: "999" }),
  }), context);
  assert.deepEqual(await (await GET(new NextRequest(url), context)).json(), { title: "강의 2기", round: 1, notice: "공지", ready: true });
  assert.equal((await post("")).status, 401);
  assert.equal((await post("?action=login", "", "https://example.org")).status, 403);
  const start = await post("?action=login");
  const redirect = new URL(start.headers.get("location")!);
  assert.equal(redirect.searchParams.get("scope"), "name,phone_number,account_email");
  const state = redirect.searchParams.get("state");
  const callbackUrl = redirect.searchParams.get("redirect_uri") + "?code=test&state=" + state;
  assert.equal((await callback(new NextRequest(callbackUrl))).status, 400);
  const login = () => callback(new NextRequest(callbackUrl, { headers: { cookie: "attendance_state_" + bookId + "=" + state } }));
  assert.match((await login()).headers.get("location")!, /step=missing/);
  email = "test@example.org";
  const authenticated = await login();
  assert.equal(authenticated.headers.get("location"), origin + "/attendance/" + bookId + "?step=code");
  assert.ok(authenticated instanceof NextResponse);
  const token = authenticated.cookies.get("attendance_session")!;
  assert.ok(token.httpOnly && token.secure);
  const cookie = token.name + "=" + token.value;
  const request = new NextRequest(url, { headers: { cookie } });
  assert.equal(attendanceSession(request, "other"), null);
  assert.equal((await post("", cookie + "tampered")).status, 401);
  assert.equal((await post("", cookie)).status, 200);
  assert.deepEqual(recorded, [{ p_book_id: bookId, p_code: "000001", p_kakao_id: "123", p_name: "홍길동",
    p_phone: "01012345678", p_email: "test@example.org" }]);
  const future = Date.now() + 901000;
  t.mock.method(Date, "now", () => future);
  assert.equal(attendanceSession(request, bookId), null);
});
