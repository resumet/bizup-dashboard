import writeXlsxFile from "write-excel-file/node";
import { z } from "zod";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { authorizeFreeStudents, FreeStudentsError, loadFreeStudents } from "@/lib/free-students/server";
import { unpaidApplicants } from "@/lib/free-students/unpaid";
import { formatPhoneSalesPhone, safePhoneSalesFilenamePart } from "@/lib/phone-sales/jobs";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId } = await params;
    const { admin, user, course } = await authorizeFreeStudents(courseId);
    const input = z.object({ query: z.string() }).safeParse(await request.json().catch(() => null));
    if (!input.success) throw new FreeStudentsError("명단 검색 조건을 확인해 주세요.");
    const [free, paid] = await Promise.all([
      loadFreeStudents(admin, courseId),
      admin.rpc("paid_roster_snapshot", { p_course_id: courseId, p_actor_id: user.id }),
    ]);
    if (!free) throw new FreeStudentsError("먼저 무료수강생 명단을 업데이트해 주세요.");
    if (paid.error || !Array.isArray(paid.data?.orders) || !Array.isArray(paid.data?.enrollments)) {
      throw new FreeStudentsError("유료 결제자 명단을 확인하지 못했습니다. 다시 시도해 주세요.", 500);
    }
    const contacts = unpaidApplicants(free.rows, paid.data as RosterSnapshot, input.data.query).flatMap(({ phone, username }) => {
      const digits = String(phone ?? "").normalize("NFKC").replace(/[\s().-]/gu, "");
      if (!/^010\d{8}$/u.test(digits)) return [];
      return [{ phone: formatPhoneSalesPhone(digits), name: String(username ?? "").trim() }];
    });
    const buffer = await writeXlsxFile([
      ["전화번호", "이름"].map(value => ({ value, fontWeight: "bold" as const })),
      ...contacts.map(({ phone, name }) => [{ value: phone, type: String }, { value: name, type: String }]),
    ], { sheet: "미결제자", stickyRowsCount: 1, columns: [{ width: 20 }, { width: 16 }] }).toBuffer();
    const filename = `${safePhoneSalesFilenamePart(course.instructor_name ?? "")}-${toKoreaDate(course.free_webinar_at ?? "") || "날짜미정"}-미결제자명단.xlsx`;
    const encoded = encodeURIComponent(filename).replace(/['()*]/gu, char => "%" + char.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(buffer), { headers: { ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename*=UTF-8''" + encoded, "X-Contact-Count": String(contacts.length),
    } });
  } catch (error) {
    return Response.json({ message: error instanceof FreeStudentsError ? error.message : "미결제자 명단을 만들지 못했습니다." },
      { status: error instanceof FreeStudentsError ? error.status : 500, headers });
  }
}
