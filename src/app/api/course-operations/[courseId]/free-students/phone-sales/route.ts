import { authorizeFreeStudents, FreeStudentsError, loadFreeStudents } from "@/lib/free-students/server";
import { loadRequiredContacts } from "@/lib/free-students/required-contacts";
import { freeStudentsPhoneSalesCsv, freeStudentsPhoneSalesFilename } from "@/lib/free-students/phone-sales";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId } = await params;
    const { admin, course } = await authorizeFreeStudents(courseId);
    const [snapshot, required] = await Promise.all([
      loadFreeStudents(admin, courseId), loadRequiredContacts(admin, course.workspace_id),
    ]);
    const { contacts, csv } = freeStudentsPhoneSalesCsv(snapshot?.rows ?? [], required);
    if (!contacts.length) throw new FreeStudentsError("다운로드할 유효한 전화번호가 없습니다.");
    const filename = freeStudentsPhoneSalesFilename(course.instructor_name, course.free_webinar_at);
    const encodedFilename = encodeURIComponent(filename).replace(/['()*]/gu, char => "%" + char.charCodeAt(0).toString(16));
    return new Response(csv, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename*=UTF-8''" + encodedFilename,
      "X-Contact-Count": String(contacts.length) } });
  } catch (error) {
    return Response.json({ message: error instanceof FreeStudentsError ? error.message : "전화세일즈 명단을 만들지 못했습니다." },
      { status: error instanceof FreeStudentsError ? error.status : 500, headers });
  }
}
