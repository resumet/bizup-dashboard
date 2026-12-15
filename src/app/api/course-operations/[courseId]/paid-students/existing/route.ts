import { z } from "zod";
import { authorizeCourseOrders, CourseOrderError, courseOrderErrorResponse } from "@/lib/course-orders/server";

export const runtime = "nodejs";

const inputSchema = z.object({ courseIds: z.array(z.uuid()).min(1).max(100) });

type Course = { id: string; name: string; instructorName: string; cohort: string; status: string; webinarAt: string | null; sameInstructor: boolean };
type Order = { member_name: string | null; phone: string | null; email: string | null; payment_amount: number | null; current_amount: number | null; refund_amount: number | null };

const text = (value: unknown) => String(value ?? "").normalize("NFKC").trim();
const normalizeName = (value: unknown) => text(value).replace(/\s/gu, "").toLowerCase();
const normalizePhone = (value: unknown) => {
  let digits = text(value).replace(/\D/gu, "").replace(/^(0082|82)/u, "");
  if (digits.startsWith("10")) digits = `0${digits}`;
  return digits;
};
const normalizeEmail = (value: unknown) => text(value).toLowerCase();
const isPaidOrder = (row: Order) => Number(row.current_amount ?? 0) > 0;
const isHistoricalPaidOrder = (row: Order) => Number(row.payment_amount ?? 0) > 0 && (Number(row.current_amount ?? 0) > 0 || Number(row.refund_amount ?? 0) > 0);

function identityKeys(row: Order) {
  const name = normalizeName(row.member_name);
  if (!name) return [];
  const phone = normalizePhone(row.phone);
  const email = normalizeEmail(row.email);
  return [phone && `${name}|phone:${phone}`, email && `${name}|email:${email}`].filter(Boolean) as string[];
}

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId } = await params;
    const { admin, course } = await authorizeCourseOrders(courseId);
    const { data, error } = await admin.from("courses")
      .select("id,name,instructor_name,cohort,status,free_webinar_at")
      .eq("workspace_id", course.workspace_id).neq("id", courseId);
    if (error) throw new CourseOrderError("기존 강의 목록을 불러오지 못했습니다.", 500);
    const courses: Course[] = (data ?? []).filter((item) => item.status === "completed").map((item) => ({
      id: item.id, name: text(item.name), instructorName: text(item.instructor_name),
      cohort: text(item.cohort), status: text(item.status), webinarAt: item.free_webinar_at ?? null,
      sameInstructor: text(item.instructor_name) === text(course.instructor_name),
    })).sort((a, b) => Number(b.sameInstructor) - Number(a.sameInstructor) || (b.webinarAt ?? "").localeCompare(a.webinarAt ?? ""));
    return Response.json({ courses }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return courseOrderErrorResponse(error); }
}

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId } = await params;
    const { admin, course } = await authorizeCourseOrders(courseId);
    const parsed = inputSchema.safeParse(await request.json());
    if (!parsed.success) throw new CourseOrderError("확인할 기존 강의를 하나 이상 선택해 주세요.");
    const courseIds = [...new Set(parsed.data.courseIds)].filter((id) => id !== courseId);
    if (!courseIds.length) throw new CourseOrderError("현재 강의가 아닌 기존 강의를 선택해 주세요.");

    const [{ data: currentRows, error: currentError }, { data: previousRows, error: previousError }, { data: selectedCourses, error: coursesError }] = await Promise.all([
      admin.from("course_orders").select("member_name,phone,email,payment_amount,current_amount,refund_amount").eq("course_id", courseId),
      admin.from("course_orders").select("course_id,member_name,phone,email,payment_amount,current_amount,refund_amount").in("course_id", courseIds),
      admin.from("courses").select("id,name,instructor_name,cohort,status,free_webinar_at").eq("workspace_id", course.workspace_id).in("id", courseIds).eq("status", "completed"),
    ]);
    if (currentError || previousError || coursesError) throw new CourseOrderError("기존 수강생을 비교하지 못했습니다.", 500);

    const courseById = new Map((selectedCourses ?? []).map((item) => [item.id, {
      id: item.id, name: text(item.name), instructorName: text(item.instructor_name), cohort: text(item.cohort), status: text(item.status), webinarAt: item.free_webinar_at ?? null,
    }]));
    const previousByKey = new Map<string, { courseId: string; courseName: string; cohort: string }[]>();
    for (const row of (previousRows ?? []) as Order[] & { course_id: string }[]) {
      if (!isHistoricalPaidOrder(row)) continue;
      const courseInfo = courseById.get((row as { course_id: string }).course_id);
      if (!courseInfo) continue;
      for (const key of identityKeys(row)) {
        const list = previousByKey.get(key) ?? [];
        if (!list.some((item) => item.courseId === courseInfo.id)) list.push({ courseId: courseInfo.id, courseName: courseInfo.name, cohort: courseInfo.cohort });
        previousByKey.set(key, list);
      }
    }
    const matches = new Map<string, { name: string; phone: string; email: string; previousCourses: { courseId: string; courseName: string; cohort: string }[] }>();
    for (const row of (currentRows ?? []) as Order[]) {
      if (!isPaidOrder(row)) continue;
      const history = identityKeys(row).flatMap((key) => previousByKey.get(key) ?? []);
      const uniqueHistory = [...new Map(history.map((item) => [item.courseId, item])).values()];
      if (!uniqueHistory.length) continue;
      const key = identityKeys(row)[0] || `${normalizeName(row.member_name)}|${normalizeEmail(row.email)}`;
      const existing = matches.get(key);
      if (existing) {
        existing.previousCourses = [...new Map([...existing.previousCourses, ...uniqueHistory].map((item) => [item.courseId, item])).values()];
      } else {
        matches.set(key, { name: text(row.member_name), phone: text(row.phone), email: text(row.email), previousCourses: uniqueHistory });
      }
    }
    return Response.json({ matches: [...matches.values()].sort((a, b) => a.name.localeCompare(b.name, "ko")) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return courseOrderErrorResponse(error); }
}
