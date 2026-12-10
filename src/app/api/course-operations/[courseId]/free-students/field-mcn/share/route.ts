import { z } from "zod";
import { courseRosterSharePath, createCourseRosterShareSignature } from "@/lib/course-orders/public-share";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { isFieldMcnApplicant } from "@/lib/free-students/field-mcn";
import type { Applicant } from "@/lib/free-students/model";

type Context = { params: Promise<{ courseId: string }> };
const headers = { "Cache-Control": "private, no-store" };
const columns = "field_mcn_share_enabled,field_mcn_share_masked";

function sharePath(courseId: string) {
  const signature = createCourseRosterShareSignature(courseId, process.env.COURSE_INTAKE_SESSION_SECRET?.trim() ?? "", "field-mcn");
  return courseRosterSharePath(courseId, signature, "field-mcn");
}

function result(path: string, data: { field_mcn_share_enabled: boolean; field_mcn_share_masked: boolean } | null) {
  return Response.json({ path, enabled: data?.field_mcn_share_enabled ?? false, masked: data?.field_mcn_share_masked ?? true }, { headers });
}

function failure(error: unknown) {
  if (error instanceof FreeStudentsError) return Response.json({ message: error.message }, { status: error.status, headers });
  return Response.json({ message: "공유 설정을 처리하지 못했습니다." }, { status: 500, headers });
}

export async function GET(_: Request, { params }: Context) {
  try {
    const { courseId } = await params;
    const { admin } = await authorizeFreeStudents(courseId);
    const { data, error } = await admin.from("course_free_students").select(columns).eq("course_id", courseId).maybeSingle();
    if (error) throw error;
    return result(sharePath(courseId), data);
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { courseId } = await params;
    const { admin } = await authorizeFreeStudents(courseId);
    const path = sharePath(courseId);
    const parsed = z.object({ enabled: z.boolean(), masked: z.boolean() }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new FreeStudentsError("공유 설정을 확인해 주세요.");
    const { enabled, masked } = parsed.data;
    let update = admin.from("course_free_students").update({ field_mcn_share_enabled: enabled, field_mcn_share_masked: masked }).eq("course_id", courseId);
    if (enabled) {
      const { data, error } = await admin.from("course_free_students").select("rows,updated_at").eq("course_id", courseId).maybeSingle();
      if (error) throw error;
      if (!data || !(data.rows as Applicant[]).some(isFieldMcnApplicant)) throw new FreeStudentsError("공개할 현장속으로 신청자가 없습니다.", 409);
      update = update.eq("updated_at", data.updated_at);
    }
    const { data, error } = await update.select(columns).maybeSingle();
    if (error) throw error;
    if (enabled && !data) throw new FreeStudentsError("명단이 변경되었습니다. 다시 시도해 주세요.", 409);
    return result(path, data);
  } catch (error) { return failure(error); }
}
