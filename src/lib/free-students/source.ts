import "server-only";
import { fetchAdminCoursePage, fetchAdminCoursePageChanges } from "../bizup-admin/course-page";
import type { SourceVersion } from "../source-version";
import { parseApplicants } from "./model";

export { resolveFreeCourseId } from "../bizup-admin/course-page";

export async function fetchApplicants(link: string, request: typeof fetch = fetch) {
  const { text } = await fetchAdminCoursePage(link, "apply", request);
  return parseApplicants(text);
}

export async function fetchApplicantChanges(link: string, previous?: SourceVersion, request: typeof fetch = fetch) {
  const { text, version } = await fetchAdminCoursePageChanges(link, "apply", previous, request);
  return { rows: text === null ? null : parseApplicants(text), version };
}
