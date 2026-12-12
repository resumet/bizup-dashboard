import { hasAdminAccess } from "@/lib/admin/access";
import { courseChatFormConfigSchema, loadCourseChatFormConfig, saveCourseChatFormConfig } from "@/lib/admin/course-chat-form-config";
import { CourseChatFormScriptError, pingCourseChatFormScript, validCourseChatFormScriptUrl } from "@/lib/course-operations/chat-room-form-server";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(await createClient());
    if (!user) return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });
    const member = await requireCourseOperationsMembership(user.id);
    if (!hasAdminAccess(user.email, member.role)) {
      return Response.json({ message: "워크스페이스 관리자만 Google 설문을 연결할 수 있습니다." }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    if (body?.action === "test-saved") {
      const saved = await loadCourseChatFormConfig(member.workspace_id);
      if (!saved) return Response.json({ message: "저장된 Google 설문 연결이 없습니다." }, { status: 404 });
      await pingCourseChatFormScript(saved);
      return Response.json({ configured: true });
    }
    const parsed = courseChatFormConfigSchema.safeParse(body);
    if (!parsed.success || !validCourseChatFormScriptUrl(parsed.data.url)) {
      return Response.json({ message: "Google 웹 앱의 /exec 배포 주소와 공백 없는 32자 이상의 연결 키를 확인해 주세요." }, { status: 400 });
    }
    await pingCourseChatFormScript(parsed.data);
    await saveCourseChatFormConfig(member.workspace_id, parsed.data);
    return Response.json({ configured: true });
  } catch (error) {
    if (error instanceof CourseChatFormScriptError) return Response.json({ message: error.message }, { status: error.status });
    return Response.json({ message: "Google 설문 연결 설정을 저장하지 못했습니다." }, { status: 500 });
  }
}
