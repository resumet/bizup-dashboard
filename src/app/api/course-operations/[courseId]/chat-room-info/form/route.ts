import { z } from "zod";
import { loadCourseChatFormConfig } from "@/lib/admin/course-chat-form-config";
import { buildDefaultChatRoomFormIntroduction } from "@/lib/course-operations/chat-room-form-script";
import { CourseChatFormScriptError, generateCourseChatForm } from "@/lib/course-operations/chat-room-form-server";
import { chatRoomFormCreateSchema, chatRoomInfoFromCourse, getChatRoomInfoError, sameChatRoomDraft, type ChatRoomInfoDraft } from "@/lib/course-operations/chat-room-info";
import { courseOperationsApiError, requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

function conflict(draft: ChatRoomInfoDraft, message: string, formTitle?: string) {
  return Response.json({ draft, message, formTitle }, { status: 409 });
}

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const db = await createClient();
    const user = await requireCourseOperationsUser(db);
    const { workspace_id } = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    if (!z.uuid().safeParse(courseId).success) throw new Error("NOT_FOUND");
    const change = chatRoomFormCreateSchema.safeParse(await request.json().catch(() => null));
    if (!change.success || change.data.draft.formIntroduction === undefined || change.data.original.formIntroduction === undefined) {
      return Response.json({ message: "설문 제목(1~200자), 안내문과 단톡방 정보를 확인해 주세요." }, { status: 400 });
    }
    const original: ChatRoomInfoDraft = { ...change.data.original, formIntroduction: change.data.original.formIntroduction };
    const draft: ChatRoomInfoDraft = { ...change.data.draft, formIntroduction: change.data.draft.formIntroduction };
    const validation = getChatRoomInfoError(draft);
    if (validation) return Response.json({ message: validation }, { status: 400 });
    if (draft.questionFormUrl || draft.responseSheetUrl) {
      return Response.json({ message: "입력한 설문이나 응답 시트 주소가 있습니다. 해당 주소를 저장해 주세요." }, { status: 400 });
    }

    async function readCourse() {
      const { data, error } = await db.from("courses")
        .select("id,name,instructor_name,free_webinar_at,pre_question_form_link,pre_question_responses_link,chat_room_highlights,pre_question_form_introduction,chat_room_notice_override")
        .eq("id", courseId).eq("workspace_id", workspace_id).maybeSingle();
      if (error) throw new Error("강의의 설문 정보를 확인하지 못했습니다.");
      if (!data) throw new Error("NOT_FOUND");
      return data;
    }
    const course = await readCourse();
    const includeNoticeOverride = original.noticeOverride !== undefined;
    const current = chatRoomInfoFromCourse(course, includeNoticeOverride);
    if (current.questionFormUrl || current.responseSheetUrl) return conflict(current, "이 강의에 연결된 설문 또는 응답 시트가 있습니다. 최신 저장본을 확인해 주세요.");
    if (!sameChatRoomDraft(current, original)) return conflict(current, "다른 담당자가 단톡방 정보를 수정했습니다. 최신 저장본을 확인해 주세요.");

    const config = await loadCourseChatFormConfig(workspace_id);
    if (!config) return Response.json({ message: "Google 설문 웹 앱을 먼저 연결해 주세요." }, { status: 503 });
    const formIntroduction = draft.formIntroduction ?? buildDefaultChatRoomFormIntroduction({
      courseName: course.name, instructorName: course.instructor_name, webinarAt: course.free_webinar_at,
    });
    const formTitle = change.data.formTitle ?? course.name + " 사전질문";
    const generated = await generateCourseChatForm(config, { courseId: course.id, courseName: course.name, formTitle, formIntroduction });
    const { links } = generated;
    const recoveredExisting = generated.formIntroduction !== formIntroduction || generated.formTitle !== formTitle;
    // A previous request may have created the Google files and lost its database response.
    // Keep the losing editor's pending input local and expose the actual Google introduction.
    const next: ChatRoomInfoDraft = {
      ...(recoveredExisting ? original : draft),
      formIntroduction: generated.formIntroduction,
      questionFormUrl: links.shortRespondentUrl || links.respondentUrl, responseSheetUrl: links.responseSheetUrl,
    };
    const { data: saved, error } = await createAdminClient().rpc("save_course_chat_room_info", {
      p_course: courseId, p_workspace: workspace_id, p_original: original, p_draft: next,
    });
    if (error) return Response.json({ message: "생성한 설문 링크를 저장하지 못했습니다. 다시 시도하면 같은 폼과 시트를 연결합니다." }, { status: 500 });
    if (!saved) {
      const latest = chatRoomInfoFromCourse(await readCourse(), includeNoticeOverride);
      if (!sameChatRoomDraft(latest, next)) return conflict(latest, "생성 중 다른 담당자가 단톡방 정보를 수정했습니다. 최신 저장본을 확인해 주세요.");
    }
    if (recoveredExisting) return conflict(next, "이전에 생성한 설문과 응답 시트를 연결했습니다. 입력한 제목 또는 안내문과 Google 설문의 내용이 달라 최신 저장본을 확인해 주세요.", generated.formTitle);
    return Response.json({ draft: next, links, formTitle: generated.formTitle });
  } catch (error) {
    if (error instanceof CourseChatFormScriptError) return Response.json({ message: error.message }, { status: error.status });
    return courseOperationsApiError(error);
  }
}
