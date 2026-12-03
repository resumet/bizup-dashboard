import { COURSE_BANNER_BUCKET } from "@/lib/course-operations/banner";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { prepareCourseDocumentImage } from "@/lib/course-documents/image";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { streamImagePath, STREAM_UPLOAD_LIMIT } from "@/lib/webinar-information/stream-image";

type Context = { params: Promise<{ courseId: string }> };

async function imageLocation({ params }: Context) {
  const supabase = await createClient();
  const user = await requireCourseOperationsUser(supabase);
  const [{ courseId }, membership] = await Promise.all([params, requireCourseOperationsMembership(user.id)]);
  const { data, error } = await supabase.from("courses").select("id")
    .eq("workspace_id", membership.workspace_id).eq("id", courseId).maybeSingle();
  if (error) throw new Error("강의를 조회하지 못했습니다.");
  if (!data) throw new Error("NOT_FOUND");
  return { bucket: createAdminClient().storage.from(COURSE_BANNER_BUCKET), path: streamImagePath(membership.workspace_id, courseId) };
}

export async function GET(request: Request, context: Context) {
  try {
    const { bucket, path } = await imageLocation(context);
    const version = new URL(request.url).searchParams.get("v")?.slice(0, 64);
    const { data, error } = await bucket.download(path, { cacheNonce: version }, { cache: "no-store" });
    if (error || !data) throw new Error("스트림 이미지를 불러오지 못했습니다.");
    return new Response(data, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return courseOperationsApiError(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const { bucket, path } = await imageLocation(context);
    const file = (await request.formData()).get("file");
    if (!(file instanceof File) || !file.size) throw new Error("저장할 이미지를 선택해 주세요.");
    if (file.size > STREAM_UPLOAD_LIMIT) throw new Error("이미지는 4MB까지 저장할 수 있습니다.");
    const image = await prepareCourseDocumentImage(file);
    const { error } = await bucket.upload(path, image.buffer, { contentType: image.contentType, upsert: true, cacheControl: "0" });
    if (error) throw new Error("스트림 이미지를 저장하지 못했습니다.");
    return Response.json({ version: crypto.randomUUID() });
  } catch (error) { return courseOperationsApiError(error); }
}
