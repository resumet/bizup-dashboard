import { z } from "zod";
import { folderChange, parseInformationChange } from "@/lib/course-operations/information";
import { resetInformation } from "@/lib/course-operations/reset-information";
import { checkDriveAccess } from "@/lib/post-sales/drive";
import { isDriveFolderLink } from "@/lib/post-sales/model";
import { createAdminClient } from "@/lib/supabase/admin";

type Context = { params: Promise<{ token: string }> };
const unavailable = () => Response.json({ message: "사용할 수 없는 공개 링크입니다." }, { status: 404 });

export async function PATCH(request: Request, { params }: Context) {
  const { token } = await params;
  if (!z.uuid().safeParse(token).success) return unavailable();
  const body = await request.json().catch(() => null);
  if (body?.resetSection) return resetInformation(body, { token });
  const section = body?.section;
  if (section !== "sessions" && section !== "gifts" && section !== "giftFolder") {
    return Response.json({ message: "커리큘럼과 유료 강의 선물 목록만 수정할 수 있습니다." }, { status: 400 });
  }
  let value;
  let revision;
  try {
    const change = section === "giftFolder" ? folderChange.parse(body) : parseInformationChange(body);
    value = "url" in change ? change.url : change.rows;
    revision = change.revision;
  } catch (error) {
    const reason = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "";
    return Response.json({ message: reason && /[가-힣]/u.test(reason) ? reason : "입력값을 확인해 주세요." }, { status: 400 });
  }
  const { data, error } = await createAdminClient().rpc("save_shared_course_information", {
    p_token: token, p_revision: revision, p_section: section, p_value: value,
  });
  if (error) return Response.json({ message: "강의 정보를 저장하지 못했습니다." }, { status: 500 });
  if (data === -1) return unavailable();
  if (data === null) return Response.json({ message: "다른 변경사항이 있습니다. 새로고침 후 다시 입력해 주세요." }, { status: 409 });
  return Response.json({ revision: data });
}

export async function POST(request: Request, { params }: Context) {
  const { token } = await params;
  if (!z.uuid().safeParse(token).success) return unavailable();
  const { data, error } = await createAdminClient().from("course_information_shares")
    .select("enabled").eq("token", token).eq("enabled", true).maybeSingle();
  if (error) return Response.json({ message: "공유 상태를 확인하지 못했습니다." }, { status: 500 });
  if (!data) return unavailable();
  const body = await request.json().catch(() => null);
  if (body?.action !== "check-drive" || typeof body.url !== "string" || body.url.length > 2048 || !isDriveFolderLink(body.url)) {
    return Response.json({ message: "Google 드라이브 폴더 주소를 확인해 주세요." }, { status: 400 });
  }
  try { return Response.json(await checkDriveAccess(body.url)); }
  catch { return Response.json({ message: "폴더 권한을 확인하지 못했습니다." }, { status: 502 }); }
}
