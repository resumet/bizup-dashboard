import { surveyAnswerAccess } from "@/lib/course-operations/chat-answers-server";
import { allSurveyResponses } from "@/lib/course-operations/chat-answers";
import { surveyWorkbook } from "@/lib/course-operations/chat-answers-xlsx";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const access = await surveyAnswerAccess((await params).courseId);
    if (access.status !== 200) return Response.json({ message: access.status === 401 ? "로그인이 필요합니다." : "설문을 찾을 수 없습니다." },
      { status: access.status, headers });
    const rows = await allSurveyResponses(access.load);
    const file = await surveyWorkbook(rows);
    const title = Array.from(access.course.name.replace(/[\\/:*?"<>|]/gu, "_")).slice(0, 90).join("");
    const filename = encodeURIComponent(title + "-사전질문-답안지.xlsx").replace(/['()*]/gu, c => "%" + c.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(file), { headers: {
      ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
    } });
  } catch {
    return Response.json({ message: "답안지 엑셀 파일을 만들지 못했습니다. 다시 시도해 주세요." }, { status: 500, headers });
  }
}
