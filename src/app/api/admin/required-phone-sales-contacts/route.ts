import { z } from "zod";
import { isSuperAdminEmail } from "@/lib/admin/access";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { FreeStudentsError } from "@/lib/free-students/server";
import { normalizeKoreanMobilePhone } from "@/lib/free-students/phone-sales";
import { loadRequiredContacts } from "@/lib/free-students/required-contacts";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const contactSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력해 주세요.").max(100, "이름은 100자까지 입력할 수 있습니다."),
  phone: z.string().trim().regex(/^[0-9 -]+$/, "국내 휴대전화 번호를 입력해 주세요.")
    .transform(normalizeKoreanMobilePhone).pipe(z.string().min(1, "국내 휴대전화 번호 11자리를 입력해 주세요.")),
});

async function context() {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) throw new FreeStudentsError("로그인이 필요합니다.", 401);
  const membership = await requireCourseOperationsMembership(user.id);
  if (!isSuperAdminEmail(user.email) && membership.role !== "super_admin") {
    throw new FreeStudentsError("필수 포함 명단을 관리할 권한이 없습니다.", 403);
  }
  return { admin: createAdminClient(), workspaceId: membership.workspace_id };
}

function failure(error: unknown) {
  return Response.json({ message: error instanceof FreeStudentsError ? error.message : "필수 포함 명단을 처리하지 못했습니다." },
    { status: error instanceof FreeStudentsError ? error.status : 500, headers });
}

async function readContact(request: Request) {
  const parsed = contactSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new FreeStudentsError(parsed.error.issues[0]?.message ?? "이름과 전화번호를 확인해 주세요.");
  return parsed.data;
}

export async function GET() {
  try {
    const { admin, workspaceId } = await context();
    return Response.json(await loadRequiredContacts(admin, workspaceId), { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    const { admin, workspaceId } = await context();
    const contact = await readContact(request);
    const { error } = await admin.from("required_phone_sales_contacts").insert({ workspace_id: workspaceId, ...contact });
    if (error?.code === "23505") throw new FreeStudentsError("이미 등록된 전화번호입니다.", 409);
    if (error) throw error;
    return Response.json(contact, { headers, status: 201 });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  try {
    const { admin, workspaceId } = await context();
    const contact = await readContact(request);
    const { error } = await admin.from("required_phone_sales_contacts").delete()
      .eq("workspace_id", workspaceId).eq("phone", contact.phone).eq("name", contact.name);
    if (error) throw error;
    return new Response(null, { status: 204, headers });
  } catch (error) { return failure(error); }
}
