import { authorizeCourseOrders, CourseOrderError, courseOrderErrorResponse } from "@/lib/course-orders/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const text = (value: unknown) => String(value ?? "").normalize("NFKC").trim();
const nameKey = (value: unknown) => text(value).replace(/\s/gu, "").toLowerCase();
const phoneKey = (value: unknown) => { let digits = text(value).replace(/\D/gu, "").replace(/^(0082|82)/u, ""); if (digits.startsWith("10")) digits = `0${digits}`; return digits; };
const emailKey = (value: unknown) => text(value).toLowerCase();

export async function GET(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId: requestedId } = await params;
    let courseId = requestedId;
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(courseId)) {
      const { data: job } = await createAdminClient().from("course_jobs").select("course_id").eq("id", courseId).maybeSingle();
      if (!job?.course_id) throw new CourseOrderError("강의 정보를 찾지 못했습니다.", 404);
      courseId = job.course_id;
    }
    const { admin, course } = await authorizeCourseOrders(courseId);
    const query = new URL(request.url).searchParams;
    const name = nameKey(query.get("name"));
    const phone = phoneKey(query.get("phone"));
    const email = emailKey(query.get("email"));
    if (!name || (!phone && !email)) throw new CourseOrderError("이름과 전화번호 또는 이메일이 필요합니다.");
    const { data: courses, error: courseError } = await admin.from("courses").select("id,name,instructor_name,cohort,status").eq("workspace_id", course.workspace_id).neq("id", courseId);
    if (courseError) throw new CourseOrderError("기존 강의 목록을 조회하지 못했습니다.", 500);
    const courseIds = (courses ?? []).map(item => item.id);
    if (!courseIds.length) return Response.json({ items: [] }, { headers: { "Cache-Control": "private, no-store" } });
    const { data: orders, error: orderError } = await admin.from("course_orders").select("course_id,member_name,phone,email,payment_amount,current_amount,refund_amount").in("course_id", courseIds);
    if (orderError) throw new CourseOrderError("이전 결제 내역을 조회하지 못했습니다.", 500);
    const courseById = new Map((courses ?? []).map(item => [item.id, item]));
    const matched = new Map<string, HistoryItem>();
    for (const row of orders ?? []) {
      if (Number(row.payment_amount ?? 0) <= 0 || (Number(row.current_amount ?? 0) <= 0 && Number(row.refund_amount ?? 0) <= 0)) continue;
      const sameName = nameKey(row.member_name) === name;
      const sameContact = (phone && phoneKey(row.phone) === phone) || (email && emailKey(row.email) === email);
      if (!sameName || !sameContact) continue;
      const item = courseById.get(row.course_id); if (!item || matched.has(item.id)) continue;
      matched.set(item.id, { courseId: item.id, courseName: text(item.name), cohort: text(item.cohort), instructorName: text(item.instructor_name), status: text(item.status) });
    }
    return Response.json({ items: [...matched.values()] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return courseOrderErrorResponse(error); }
}

type HistoryItem = { courseId: string; courseName: string; cohort: string; instructorName: string; status: string };
