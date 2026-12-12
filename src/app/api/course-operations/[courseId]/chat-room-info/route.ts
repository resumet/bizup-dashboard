import { z } from "zod";
import { chatRoomInfoChangeSchema, chatRoomInfoFromCourse, getChatRoomInfoError } from "@/lib/course-operations/chat-room-info";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const user = await requireCourseOperationsUser(await createClient());
    const { workspace_id } = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    if (!z.uuid().safeParse(courseId).success) throw new Error("NOT_FOUND");
    const change = chatRoomInfoChangeSchema.safeParse(await request.json().catch(() => null));
    if (!change.success) return Response.json({ message: "단톡방 정보를 확인해 주세요." }, { status: 400 });
    const { original } = change.data;
    const draft = {
      ...change.data.draft,
      questionFormUrl: change.data.draft.questionFormUrl.trim(),
      responseSheetUrl: change.data.draft.responseSheetUrl.trim(),
    };
    const validationError = getChatRoomInfoError(draft);
    if (validationError) return Response.json({ message: validationError }, { status: 400 });

    const admin = createAdminClient();
    const { data: saved, error } = await admin.rpc("save_course_chat_room_info", {
      p_course: courseId, p_workspace: workspace_id, p_original: original, p_draft: draft,
    });
    if (error) return Response.json({ message: "단톡방 정보를 저장하지 못했습니다." }, { status: 500 });
    if (saved) return Response.json({ draft });

    const { data: course, error: readError } = await admin.from("courses")
      .select("pre_question_form_link,pre_question_responses_link,chat_room_highlights,pre_question_form_introduction")
      .eq("id", courseId).eq("workspace_id", workspace_id).maybeSingle();
    if (readError) return Response.json({ message: "저장된 단톡방 정보를 확인하지 못했습니다." }, { status: 500 });
    if (!course) throw new Error("NOT_FOUND");
    const current = {
      ...chatRoomInfoFromCourse(course),
      formIntroduction: draft.formIntroduction === undefined ? undefined : course.pre_question_form_introduction,
    };
    if (current.questionFormUrl === draft.questionFormUrl && current.responseSheetUrl === draft.responseSheetUrl &&
      current.highlights === draft.highlights && current.formIntroduction === draft.formIntroduction) {
      return Response.json({ draft });
    }
    return Response.json({ draft: current, message: "다른 담당자가 단톡방 정보를 수정했습니다. 최신 내용을 확인해 주세요." }, { status: 409 });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
