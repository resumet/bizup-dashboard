import {
  authorizeCourseOrders,
  courseOrderErrorResponse,
  CourseOrderError,
  loadCourseOrders,
  loadPaidRosterSnapshot,
  readCourseOrderUpload,
  saveCourseOrders,
  syncPaidRosterAfterOrderImport,
} from "@/lib/course-orders/server";
import { buildCourseOrderPreview, selectCourseOrders, shortestSelectedCourseName } from "@/lib/course-orders/parse";
import { buildCourseOrderUpdateReview } from "@/lib/course-orders/update-review";
import { invalidateCourseOperationsList } from "@/lib/course-operations/list-cache";

export const runtime = "nodejs";
type Context = { params: Promise<{ courseId: string }> };

export async function GET(_: Request, { params }: Context) {
  try {
    const { courseId } = await params;
    const { admin, course } = await authorizeCourseOrders(courseId);
    return Response.json(await loadCourseOrders(admin, courseId, course.free_webinar_at), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return courseOrderErrorResponse(error); }
}

function readProductNames(form: FormData, key: string): string[] {
  let names: unknown;
  try { names = JSON.parse(String(form.get(key))); }
  catch { throw new CourseOrderError("주문항목 선택 형식이 올바르지 않습니다."); }
  if (!Array.isArray(names) || !names.every(name => typeof name === "string")) {
    throw new CourseOrderError("주문항목 선택 형식이 올바르지 않습니다.");
  }
  return [...new Set<string>(names)];
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { courseId } = await params;
    const { admin, user, course } = await authorizeCourseOrders(courseId);
    const form = await request.formData();
    const action = form.get("action");
    if (action !== "preview" && action !== "apply") throw new CourseOrderError("화면을 새로고침한 후 변경 내역을 확인해 주세요.", 409);
    const { rows, fileName } = await readCourseOrderUpload(form);
    const preview = buildCourseOrderPreview(rows, course.name);
    const saved: string[] = course.order_matched_products;
    const savedSet = new Set(saved);
    const matched = preview.products.filter(product => savedSet.has(product.name)).map(product => product.name);
    const provided = form.has("products");
    if (action === "preview" && !provided && (!matched.length || form.get("choose") === "true")) {
      return Response.json({ phase: "select", preview, savedProducts: saved });
    }

    const products = provided ? readProductNames(form, "products") : saved;
    const expected = form.has("expectedProducts") ? readProductNames(form, "expectedProducts") : saved;
    const selected = selectCourseOrders(rows, provided ? products : matched);
    const courseName = provided && form.get("preserveCourseName") !== "true" ? shortestSelectedCourseName(products) : course.name;
    if (provided && (!courseName || courseName.length > 200)) throw new CourseOrderError("선택한 주문항목의 강의명은 1~200자여야 합니다.");
    if (JSON.stringify(expected) !== JSON.stringify(saved)) throw new CourseOrderError("연결 항목이 변경되었습니다. 파일을 다시 선택해 주세요.", 409);
    const snapshot = await loadPaidRosterSnapshot(admin, courseId, user.id);
    const review = buildCourseOrderUpdateReview(snapshot, selected, courseName, products);
    if (action === "preview") {
      return Response.json({ phase: "review", review, savedProducts: saved, courseName });
    }
    if (form.get("token") !== review.token) throw new CourseOrderError("미리보기 이후 내역이 변경되었습니다. 파일을 다시 선택해 주세요.", 409);
    await saveCourseOrders(admin, courseId, user.id, fileName, selected, {
      expected, products, courseName: provided && courseName !== course.name ? courseName : null,
    });
    if (courseName !== course.name) invalidateCourseOperationsList();
    const warnings: string[] = [];
    let paidRosterSync = null;
    try {
      paidRosterSync = await syncPaidRosterAfterOrderImport(
        admin,
        courseId,
        user.id,
      );
    } catch (syncError) {
      warnings.push(
        syncError instanceof Error
          ? `${syncError.message} 주문내역은 정상 저장되었습니다.`
          : "유료수강생 명단을 자동 갱신하지 못했습니다. 주문내역은 정상 저장되었습니다.",
      );
    }
    return Response.json(
      {
        phase: "applied",
        savedCount: selected.length,
        courseName,
        paidRosterSync,
        warning: warnings.join(" ") || undefined,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) { return courseOrderErrorResponse(error); }
}
