import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { submissionSchema } from "@/lib/course-operations/chat-survey";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!z.uuid().safeParse(token).success) return new Response(null, { status: 404 });
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 32000) return new Response(null, { status: 400 });
  const parsed = submissionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "필수 문항과 개인정보 동의를 확인해 주세요." }, { status: 400 });
  const { data, error } = await createAdminClient().rpc("submit_course_chat_answer", {
    p_token: token, p_submission: parsed.data.submissionId, p_answers: parsed.data.answers,
  });
  if (error) return Response.json({ message: "제출하지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  if (!data) return Response.json({ message: "현재 응답을 받지 않는 설문입니다." }, { status: 410 });
  return Response.json({ submitted: true });
}
