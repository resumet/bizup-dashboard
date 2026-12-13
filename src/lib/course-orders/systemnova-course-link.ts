const courseOrigins = new Set(["https://www.bizupclass.com", "https://bizupclass.com", "https://admin.systemnova.co.kr"]);
const shortOrigins = new Set(["https://m.site.naver.com", "https://bizup.im"]);
const paidCoursePath = /^\/courses\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:\/students)?\/?$/iu;

/** Short links are followed without a login cookie. Only the final course ID goes to the admin client. */
export async function resolvePaidCourseId(link: string, request: typeof fetch = fetch): Promise<string | null> {
  if (!URL.canParse(link)) return null;
  let url = new URL(link);
  const signal = AbortSignal.timeout(10_000);
  for (let hop = 0; hop <= 4; hop++) {
    if (url.username || url.password) return null;
    if (courseOrigins.has(url.origin)) return paidCoursePath.exec(url.pathname)?.[1].toLowerCase() ?? null;
    if (hop === 4 || !shortOrigins.has(url.origin) || !/^\/[\w-]+\/?$/u.test(url.pathname)) return null;
    const response = await request(url, { redirect: "manual", cache: "no-store", signal });
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (response.status >= 500 || response.status === 429) throw new Error("결제페이지의 단축 주소를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    if (response.status < 300 || response.status >= 400 || !location || !URL.canParse(location, url)) return null;
    url = new URL(location, url);
  }
  return null;
}
