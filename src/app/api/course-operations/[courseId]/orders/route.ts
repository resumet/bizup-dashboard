import {
  authorizeCourseOrders,
  courseOrderErrorResponse,
  CourseOrderError,
  loadCourseOrders,
  readCourseOrderUpload,
  saveCourseOrders,
  syncPaidRosterAfterOrderImport,
} from "@/lib/course-orders/server";
import { buildCourseOrderPreview, selectCourseOrders, shortestSelectedCourseName } from "@/lib/course-orders/parse";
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
    const { rows, fileName } = await readCourseOrderUpload(form);
    const preview = buildCourseOrderPreview(rows, course.name);
    const saved: string[] = course.order_matched_products;
    const savedSet = new Set(saved);
    const matched = preview.products.filter(product => savedSet.has(product.name)).map(product => product.name);
    const provided = form.has("products");
    if (!provided && (!matched.length || form.get("choose") === "true")) {
      return Response.json({ needsSelection: true, preview, savedProducts: saved });
    }

    const products = provided ? readProductNames(form, "products") : saved;
    const expected = form.has("expectedProducts") ? readProductNames(form, "expectedProducts") : saved;
    const selected = selectCourseOrders(rows, provided ? products : matched);
    const courseName = provided ? shortestSelectedCourseName(products) : course.name;
    if (provided && (!courseName || courseName.length > 200)) throw new CourseOrderError("선택한 주문항목의 강의명은 1~200자여야 합니다.");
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
        needsSelection: false,
        savedCount: selected.length,
        courseName,
        paidRosterSync,
        warning: warnings.join(" ") || undefined,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) { return courseOrderErrorResponse(error); }
}
