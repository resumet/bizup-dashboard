import { prepareCourseDocumentImage } from "@/lib/course-documents/image";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { validateWarmupImage, warmupDays, warmupImageLimit } from "@/lib/webinar-messages/warmups";

type Context = { params: Promise<{ courseId: string; day: string }> };

async function authorize(context: Context) {
  const { courseId, day } = await context.params;
  const daysBefore = warmupDays.find(value => String(value) === day);
  if (daysBefore === undefined) throw new FreeStudentsError("예열 메시지 일자를 확인해 주세요.", 404);
  const { admin, course } = await authorizeFreeStudents(courseId);
  return { table: admin.from("webinar_chat_warmups"), courseId: course.id, daysBefore };
}

function failure(error: unknown) {
  const expected = error instanceof FreeStudentsError;
  return Response.json({ message: expected ? error.message : "예열 메시지를 처리하지 못했습니다." },
    { status: expected ? error.status : 500 });
}

export async function GET(_request: Request, context: Context) {
  try {
    const { table, courseId, daysBefore } = await authorize(context);
    const { data, error } = await table.select("image_webp").eq("course_id", courseId).eq("days_before", daysBefore).maybeSingle();
    if (error) throw error;
    if (!data?.image_webp) throw new FreeStudentsError("저장된 이미지가 없습니다.", 404);
    const image = Buffer.from(data.image_webp.slice(2), "hex");
    return new Response(new Uint8Array(image), { headers: {
      "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const origin = request.headers.get("origin");
    const url = new URL(request.url);
    // Next can normalize a loopback URL to localhost while the browser uses the incoming Host.
    const host = request.headers.get("host");
    if (origin && origin !== url.origin && !(host && origin === url.protocol + "//" + host)) {
      throw new FreeStudentsError("요청 출처를 확인해 주세요.", 403);
    }
    const { table, courseId, daysBefore } = await authorize(context);
    const form = await request.formData().catch(() => { throw new FreeStudentsError("이미지와 문구를 확인해 주세요."); });
    const body = form.get("body");
    const revisionValue = form.get("revision");
    const action = form.get("imageAction");
    if (typeof body !== "string" || body.length > 30000 || typeof revisionValue !== "string" || !/^\d{1,9}$/.test(revisionValue)
      || (action !== "replace" && action !== "keep" && action !== "remove")) {
      throw new FreeStudentsError("예열 문구와 이미지 설정을 확인해 주세요.");
    }
    const revision = Number(revisionValue);
    const values: { body: string; revision: number; image_webp?: string | null } = { body, revision: revision + 1 };
    if (action === "remove") values.image_webp = null;
    if (action === "replace") {
      const file = form.get("image");
      if (!(file instanceof File)) throw new FreeStudentsError("이미지 파일을 선택해 주세요.");
      try {
        validateWarmupImage(file);
        const image = await prepareCourseDocumentImage(file);
        if (image.buffer.length > warmupImageLimit) throw new Error("이미지 크기를 줄여 다시 선택해 주세요.");
        values.image_webp = "\\x" + image.buffer.toString("hex");
      } catch (error) { throw new FreeStudentsError(error instanceof Error ? error.message : "이미지를 확인해 주세요."); }
    }
    const write = revision === 0 ? table.insert({ course_id: courseId, days_before: daysBefore, ...values })
      : table.update(values).eq("course_id", courseId).eq("days_before", daysBefore).eq("revision", revision);
    const { data, error } = await write.select("days_before,body,has_image,revision").maybeSingle();
    if (error?.code === "23505" || (!error && !data)) throw new FreeStudentsError("다른 운영자가 먼저 저장했습니다. 새로고침 후 다시 시도해 주세요.", 409);
    if (error) throw error;
    return Response.json(data);
  } catch (error) { return failure(error); }
}
