import { z } from "zod";
import { chatRoomFormCreateSchema, getChatRoomInfoError } from "@/lib/course-operations/chat-room-info";
import { surveyDraft } from "@/lib/course-operations/chat-survey";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const schema = z.strictObject({
  change: chatRoomFormCreateSchema, accepting: z.boolean(), revision: z.int().nonnegative(),
});

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const member = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    if (!z.uuid().safeParse(courseId).success) throw new Error("NOT_FOUND");
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !parsed.data.change.formTitle) return Response.json({ message: "설문 제목과 내용을 확인해 주세요." }, { status: 400 });
    const { change, accepting, revision } = parsed.data;
    const admin = createAdminClient();
    const { data: current, error } = await admin.from("course_chat_surveys").select("token")
      .eq("course_id", courseId).maybeSingle();
    if (error) throw new Error("설문 설정을 확인하지 못했습니다.");
    const token = current?.token ?? crypto.randomUUID();
    const origin = process.env.NODE_ENV === "development" ? new URL(request.url).origin
      : "https://" + (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "bizup-dashboard.vercel.app");
    const draft = surveyDraft(change.draft, origin, courseId, token);
    const invalid = getChatRoomInfoError(draft);
    if (invalid) return Response.json({ message: invalid }, { status: 400 });
    const saved = await admin.rpc("save_course_chat_survey", {
      p_course: courseId, p_workspace: member.workspace_id, p_original: change.original,
      p_draft: draft, p_token: token, p_title: change.formTitle, p_accepting: accepting, p_revision: revision,
    });
    if (saved.error) throw new Error("설문을 저장하지 못했습니다.");
    if (!saved.data) return Response.json({ message: "다른 담당자가 변경한 내용이 있습니다. 새로고침 후 다시 확인해 주세요." }, { status: 409 });
    return Response.json({ draft, token, revision: revision + 1, title: change.formTitle, accepting });
  } catch (error) { return courseOperationsApiError(error); }
}
