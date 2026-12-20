import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { loadAttendance, saveAttendance } from "@/lib/course-attendance/server";

type Context = { params: Promise<{ courseId: string }> };
async function handle(request: Request, { params }: Context) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "요청 형식을 확인해 주세요." }, { headers, status: 415 });
  }
  try {
    const access = await authorizeFreeStudents((await params).courseId);
    const result = request.method === "PUT"
      ? await saveAttendance(access, await request.json().catch(() => null))
      : await loadAttendance(access);
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof FreeStudentsError) return Response.json({ error: error.message }, { headers, status: error.status });
    return Response.json({ error: "출석부를 처리하지 못했습니다. 다시 시도해 주세요." }, { headers, status: 500 });
  }
}
export { handle as POST, handle as PUT };
