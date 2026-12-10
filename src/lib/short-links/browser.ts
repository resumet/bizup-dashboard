import { courseFieldLinkRequest, shortLinkDuplicateResponseSchema, shortLinkResultSchema, type CourseFieldLinkRequest } from "./model";

export class ShortLinkIssueError extends Error {
  constructor(message: string, readonly status: number, readonly reviewToken?: string) { super(message); }
}

// All screens call this gateway. Provider access and credentials stay on the server.
export async function issueCourseShortLink(input: CourseFieldLinkRequest, request: typeof fetch = fetch) {
  const parsed = courseFieldLinkRequest.safeParse(input);
  if (!parsed.success) throw new Error("강의와 발급할 링크의 주소를 확인해 주세요.");
  const { course_id: courseId, ...body } = parsed.data;
  let response: Response;
  try {
    response = await request(`/api/course-operations/${courseId}/short-links`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(35000),
    });
  } catch { throw new Error("짧은 주소 요청에 응답이 없습니다. 잠시 후 다시 시도해 주세요."); }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 409) {
      const duplicate = shortLinkDuplicateResponseSchema.safeParse(result);
      if (duplicate.success) throw new ShortLinkIssueError(duplicate.data.message, 409, duplicate.data.reviewToken);
    }
    throw new ShortLinkIssueError(typeof result?.message === "string" ? result.message : "짧은 주소를 발급하지 못했습니다.", response.status);
  }
  const validated = shortLinkResultSchema.safeParse(result);
  if (!validated.success) throw new Error("짧은 주소 응답이 올바르지 않습니다.");
  return validated.data;
}
