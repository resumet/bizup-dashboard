import "server-only";
import { fetchApplicantChanges, fetchApplicants, resolveFreeCourseId } from "@/lib/free-students/source";
import type { SourceVersion } from "@/lib/source-version";

export async function loadAdLandingApplicants(baseUrl: string, googleUrl: string, previous?: SourceVersion, request: typeof fetch = fetch) {
  if (!baseUrl && !googleUrl) throw new Error("강의 상세에서 기본 또는 구글전용 랜딩페이지를 등록해 주세요.");
  if (baseUrl && googleUrl && baseUrl !== googleUrl) {
    const [baseId, googleId] = await Promise.all([baseUrl, googleUrl].map(url => resolveFreeCourseId(url, request)));
    // UTM links, short links, and admin links may resolve to the same applicant list.
    baseUrl = `https://admin.systemnova.co.kr/free-courses/${baseId.toLowerCase()}`;
    googleUrl = `https://admin.systemnova.co.kr/free-courses/${googleId.toLowerCase()}`;
  }
  const [base, googleRows] = await Promise.all([
    baseUrl ? fetchApplicantChanges(baseUrl, previous, request) : null,
    googleUrl && googleUrl !== baseUrl ? fetchApplicants(googleUrl, request) : [],
  ]);
  return { base, googleRows };
}
