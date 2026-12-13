import "server-only";
import { sourceRequestHeaders, sourceVersion, type SourceVersion } from "../source-version";

const origin = "https://admin.systemnova.co.kr";
const allowedOrigins = new Set([origin, "https://www.bizupclass.com", "https://bizupclass.com", "https://m.site.naver.com"]);
type AdminCoursePage = "apply" | "tracking" | "students";

export async function resolveFreeCourseId(link: string, request: typeof fetch = fetch): Promise<string> {
  let url: URL;
  try { url = new URL(link); } catch { throw new Error("강의 상세에서 무료 랜딩페이지 링크를 저장해 주세요."); }
  for (let attempt = 0; attempt < 5; attempt++) {
    if (!allowedOrigins.has(url.origin) || url.username || url.password) throw new Error("비즈업 무료 랜딩페이지 또는 네이버 단축 링크를 사용해 주세요.");
    const id = /^\/free-courses\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:\/apply)?\/?$/i.exec(url.pathname)?.[1];
    if (id && url.hostname !== "m.site.naver.com") return id;
    if (url.hostname !== "m.site.naver.com") break;
    const response = await request(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15000) });
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (response.status < 300 || response.status > 399 || !location) break;
    url = new URL(location, url);
  }
  throw new Error("무료 랜딩페이지에서 강의 ID를 확인하지 못했습니다. 강의 링크를 확인해 주세요.");
}

export async function fetchAdminCoursePage(source: string, page: AdminCoursePage, request: typeof fetch = fetch) {
  const result = await fetchAdminCoursePageChanges(source, page, undefined, request);
  if (result.text === null) throw new Error("시스템노바 어드민 응답이 비어 있습니다.");
  return { ...result, text: result.text };
}

export async function fetchAdminCoursePageChanges(source: string, page: AdminCoursePage, previous?: SourceVersion, request: typeof fetch = fetch) {
  const courseId = page === "students" ? source : await resolveFreeCourseId(source, request);
  if (page === "students" && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(courseId)) {
    throw new Error("시스템노바 어드민의 유료 강의 ID를 확인해 주세요.");
  }
  const id = process.env.SYSTEMNOVA_ADMIN_ID?.trim();
  const password = process.env.SYSTEMNOVA_ADMIN_PASSWORD;
  if (!id || !password) throw new Error("시스템노바 어드민 로그인 정보가 설정되지 않았습니다.");
  const login = await request(`${origin}/api/login`, {
    method: "POST", headers: { "content-type": "application/json", "accept": "application/json" },
    body: JSON.stringify({ id, password }), redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  const cookie = login.headers.getSetCookie().find(value => value.startsWith("AdminSession="))?.split(";")[0];
  await login.body?.cancel();
  if (!login.ok || !cookie) throw new Error("시스템노바 어드민 로그인에 실패했습니다. 로그인 설정을 확인해 주세요.");
  const url = `${origin}/${page === "students" ? "courses" : "free-courses"}/${courseId}/${page}`;
  const conditional = sourceRequestHeaders(url, previous);
  const response = await request(url, {
    headers: { cookie, ...(page === "tracking" ? { accept: "text/html" } : { rsc: "1", accept: "text/x-component" }), ...conditional },
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(60000),
  });
  if (response.status === 304 && conditional && previous) return { courseId, text: null, version: previous };
  if (!response.ok) { await response.body?.cancel(); throw new Error("시스템노바 어드민에 접속하지 못했습니다. 강의 링크와 계정 권한을 확인해 주세요."); }
  const text = await response.text();
  if (text.includes("NEXT_REDIRECT")) throw new Error("시스템노바 어드민 인증이 만료되었습니다. 다시 가져와 주세요.");
  const version = sourceVersion(url, response, text);
  return { courseId, text: previous?.url === url && previous.digest === version.digest ? null : text, version };
}
