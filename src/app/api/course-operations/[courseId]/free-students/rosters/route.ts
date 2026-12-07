import { z } from "zod";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { getWebinarDayDifference } from "@/lib/course-operations/webinar-proximity";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { listRosterBuilderCourses, loadRosterBuilderApplicants } from "@/lib/free-students/roster-builder-server";
import { buildFreeStudentRosterWorkbook, freeStudentRosterEntries } from "@/lib/free-students/roster-workbook";
import { safePhoneSalesFilenamePart } from "@/lib/phone-sales/jobs";

export const runtime = "nodejs";
export const maxDuration = 180;

type RouteContext = { params: Promise<{ courseId: string }> };
const headers = { "Cache-Control": "private, no-store" };
const selection = z.object({
  courseIds: z.array(z.uuid()).min(1),
  excludePaidCourseIds: z.array(z.uuid()),
  format: z.enum(["simple", "original"]),
  estimate: z.boolean().optional(),
});

function errorResponse(error: unknown) {
  const known = error instanceof FreeStudentsError;
  return Response.json({ message: known ? error.message : "무료수강생 명단을 준비하지 못했습니다. 다시 시도해 주세요." }, {
    status: known ? error.status : 500, headers,
  });
}

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { courseId } = await params;
    const context = await authorizeFreeStudents(courseId);
    const courses = await listRosterBuilderCourses(context);
    const today = toKoreaDate(new Date().toISOString());
    return Response.json({
      instructorName: context.course.instructor_name?.trim() ?? "",
      courses: courses.map(({ id, name, cohort, freeWebinarAt, applicantCount }) => ({
        id, name, cohort, count: applicantCount,
        showInitially: id === courseId || (getWebinarDayDifference(freeWebinarAt ?? "", today) ?? -1) >= 0,
      })),
    }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { courseId } = await params;
    const context = await authorizeFreeStudents(courseId);
    const input = selection.safeParse(await request.json().catch(() => null));
    if (!input.success) throw new FreeStudentsError("강의를 하나 이상 선택하고 명단 형식을 확인해 주세요.");
    const { courseIds, excludePaidCourseIds, format } = input.data;
    const courses = await loadRosterBuilderApplicants(context, courseIds, excludePaidCourseIds);
    if (input.data.estimate) return Response.json({ count: freeStudentRosterEntries(courses).length }, { headers });
    const { buffer, count } = await buildFreeStudentRosterWorkbook(courses, format);
    const instructor = safePhoneSalesFilenamePart(context.course.instructor_name ?? "");
    const filename = `${instructor}_${format === "simple" ? "단순명단" : "원본명단"}_${toKoreaDate(new Date().toISOString())}.xlsx`;
    return new Response(new Uint8Array(buffer), { headers: {
      ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/gu, ch => "%" + ch.charCodeAt(0).toString(16))}`,
      "X-Contact-Count": String(count),
    } });
  } catch (error) {
    return errorResponse(error);
  }
}
