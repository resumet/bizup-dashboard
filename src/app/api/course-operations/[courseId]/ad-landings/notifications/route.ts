import { z } from "zod";
import { salesContext } from "@/lib/post-sales/server";
import { courseDocumentErrorResponse } from "@/lib/course-documents/server";
import { messageInfo, sendCompletion } from "@/lib/course-ad-landings/notifications";
import { previewCompletion } from "@/lib/course-ad-landings/notification-preview";

const input = z.object({
  action: z.enum(["save", "alimtalk", "lms", "preview-alimtalk", "preview-lms"]),
  code: z.string().trim().max(30),
  alimtalk: z.boolean(),
  lms: z.boolean(),
}).strict();

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
    const { courseId } = await params;
    const { admin, course } = await salesContext(courseId);
    const { action, code, alimtalk, lms } = input.parse(await request.json());
    if (action !== "save" || alimtalk || lms) {
      const { data, error } = await admin.from("courses").select("free_webinar_at").eq("id", courseId).single();
      if (error) throw new Error("웨비나 일시를 확인할 수 없습니다.");
      const preview = action === "preview-alimtalk" || action === "preview-lms";
      const info = messageInfo({ ...course, ...data }, code || (preview ? "[입장코드 미입력]" : ""));
      if (preview) {
        return Response.json(await previewCompletion(action === "preview-alimtalk" ? "alimtalk" : "lms", info));
      }
      if (action !== "save") {
        const status = await sendCompletion(action, { applicant_name: "테스트", phone: "01023787490" }, info);
        if (status !== "accepted") throw new Error(status === "unknown"
          ? "접수 여부가 불확실합니다. 재발송 전에 슝 내역을 확인하세요."
          : "슝 테스트 발송에 실패했습니다. 템플릿과 발신 설정을 확인하세요.");
        return Response.json({ status });
      }
    }
    const saved = await admin.from("course_ad_landings")
      .update({ notify_alimtalk: alimtalk, notify_lms: lms, free_chat_code: code })
      .eq("course_id", courseId).eq("variant", "domestic").select("course_id").maybeSingle();
    if (saved.error) throw new Error("발송 설정을 저장하지 못했습니다.");
    if (!saved.data) throw new Error("국내매체 랜딩을 먼저 저장해 주세요.");
    return Response.json({ saved: true });
  } catch (error) { return courseDocumentErrorResponse(error); }
}
