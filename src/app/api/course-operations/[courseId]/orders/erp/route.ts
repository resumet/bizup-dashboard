import { authorizeCourseOrders, CourseOrderError, loadPaidRosterSnapshot, readCourseOrderUpload } from "@/lib/course-orders/server";
import { buildCourseOrderPreview, selectCourseOrders } from "@/lib/course-orders/parse";
import { applyErpOrderImport, getErpRecovery, restoreErpOrderImport } from "@/lib/course-orders/erp-recovery";
import { checkErpDates, checkErpId, checkErpProducts, loadErpPreview, reviewErpOrders, storeErpPreview } from "@/lib/course-orders/erp-preview";
import { ErpOrderError, fetchErpOrderWorkbook } from "@/lib/systemnova-erp/server";

export const runtime = "nodejs";
export const maxDuration = 120;
type Context = { params: Promise<{ courseId: string }> };

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function failure(error: unknown) {
  if (error instanceof CourseOrderError || error instanceof ErpOrderError) return json({ message: error.message }, error.status);
  return json({ message: "ERP 주문내역을 처리하지 못했습니다. 다시 시도해 주세요." }, 500);
}

async function context(params: Context["params"]) {
  const { courseId } = await params;
  const session = await authorizeCourseOrders(courseId);
  if (!process.env.SYSTEMNOVA_ERP_WORKSPACE_ID) throw new CourseOrderError("ERP 워크스페이스 연결을 확인해 주세요.", 503);
  if (session.course.workspace_id !== process.env.SYSTEMNOVA_ERP_WORKSPACE_ID) {
    throw new CourseOrderError("이 워크스페이스에는 ERP 계정이 연결되지 않았습니다.", 403);
  }
  const { data, error } = await session.admin.from("courses").select("instructor_name,instructor_nickname")
    .eq("id", courseId).eq("workspace_id", session.course.workspace_id).single();
  if (error || !data) throw new CourseOrderError("강사 정보를 불러오지 못했습니다.", 500);
  return { ...session, courseId, instructor: { instructor_name: String(data.instructor_name ?? "").trim(),
    instructor_nickname: String(data.instructor_nickname ?? "").trim() } };
}

export async function GET(_: Request, { params }: Context) {
  try {
    const { admin, courseId, instructor } = await context(params);
    const last = await getErpRecovery(admin, courseId);
    return json({ instructorName: instructor.instructor_name || instructor.instructor_nickname,
      latest: last ? { id: last.importId, createdAt: last.createdAt } : null });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { admin, courseId, user, course, instructor } = await context(params);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") throw new CourseOrderError("ERP 요청 형식을 확인해 주세요.");
    if (body.action === "restore") {
      await restoreErpOrderImport(admin, courseId, user.id, checkErpId(body.importId));
      return json({ success: true, courseName: course.name });
    }
    const savedProducts: string[] = course.order_matched_products ?? [];
    if (body.action === "fetch") {
      const dates = checkErpDates(body.startDate, body.endDate);
      const workbook = await fetchErpOrderWorkbook({ instructorName: instructor.instructor_name,
        instructorNickname: instructor.instructor_nickname, ...dates });
      const last = await getErpRecovery(admin, courseId);
      const result = { instructorName: workbook.instructorName, savedProducts: last?.products?.length ? last.products : savedProducts };
      if (!workbook.sourceRowCount) return json({ ...result, preview: { totalCount: 0, products: [] }, token: null });
      if (!workbook.file) throw new CourseOrderError("ERP 엑셀을 내려받지 못했습니다.", 502);
      const form = new FormData();
      form.set("file", workbook.file);
      let rows;
      try { ({ rows } = await readCourseOrderUpload(form)); }
      catch (err) { throw new CourseOrderError(err instanceof Error ? err.message : "ERP 엑셀 형식을 확인해 주세요.", 422); }
      const token = await storeErpPreview(admin, courseId, user.id, { ...instructor,
        file_name: `ERP 주문 ${workbook.instructorName} ${dates.startDate}~${dates.endDate}.xlsx`,
        expected_products: savedProducts, rows });
      return json({ ...result, token, preview: buildCourseOrderPreview(rows, course.name) });
    }
    if (body.action !== "review" && body.action !== "apply") throw new CourseOrderError("ERP 작업을 다시 선택해 주세요.");
    const requestId = checkErpId(body.token);
    const products = checkErpProducts(body.products);
    const preview = await loadErpPreview(admin, courseId, user.id, requestId);
    if (JSON.stringify(preview.expected_products) !== JSON.stringify(savedProducts) ||
        preview.instructor_name !== instructor.instructor_name || preview.instructor_nickname !== instructor.instructor_nickname) {
      throw new CourseOrderError("강사 또는 연결 주문항목이 변경됐습니다. ERP에서 다시 조회해 주세요.", 409);
    }
    let rows;
    try { rows = selectCourseOrders(preview.rows, products); }
    catch (err) { throw new CourseOrderError(err instanceof Error ? err.message : "주문항목을 확인해 주세요."); }
    const snapshot = await loadPaidRosterSnapshot(admin, courseId, user.id);
    const review = reviewErpOrders(snapshot, rows, products);
    if (body.action === "review") {
      const offset = body.offset ?? 0;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > review.changes.length) {
        throw new CourseOrderError("변경 내역 페이지를 다시 확인해 주세요.");
      }
      if (offset && body.reviewToken !== review.token) throw new CourseOrderError("주문이 변경됐습니다. 미리보기를 다시 확인해 주세요.", 409);
      const changes = review.changes.slice(offset, offset + 50);
      return json({ review: { ...review, changes, changeCount: review.changes.length }, courseName: course.name });
    }
    if (review.token !== body.reviewToken) throw new CourseOrderError("주문 또는 수강생 명단이 변경됐습니다. 변경 내역을 다시 확인해 주세요.", 409);
    const roster = review.roster;
    if (!review.changes.length && !roster.addedCount && !roster.updatedCount && !roster.removedCount) {
      return json({ success: true, unchanged: true, courseName: course.name, savedCount: 0 });
    }
    const { importId, paidRosterSync } = await applyErpOrderImport(admin, {
      courseId, userId: user.id, fileName: preview.file_name, rows, products, snapshot, expectedProducts: savedProducts, requestId,
    });
    return json({ success: true, importId, courseName: course.name, savedCount: rows.length, paidRosterSync });
  } catch (error) { return failure(error); }
}
