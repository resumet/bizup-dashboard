import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasAdminAccess } from "@/lib/admin/access";
import { isAccountDisabled } from "@/lib/admin/account-status";
import { warmupHash } from "@/lib/warmup/ai-grant";
import { validateAiDraft } from "@/lib/warmup/ai-draft";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const denied = () =>
  reply(
    {
      error:
        "인증이 만료되었거나 사용할 수 없는 링크입니다. 새 링크를 요청해 주세요.",
    },
    401,
  );
async function handle(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return denied();
    if (
      req.headers.get("x-warmup") !== "1" ||
      (req.method !== "GET" && req.headers.get("origin") !== req.nextUrl.origin)
    )
      return reply({ error: "요청 출처를 확인해 주세요." }, 403);
    const exchange = req.method === "POST";
    const cookie = "__Secure-warmup-" + id;
    const token = exchange
      ? (await req.json().catch(() => null))?.ticket
      : req.cookies.get(cookie)?.value;
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
      return denied();
    const hash = warmupHash(exchange ? "ticket" : "session", token);
    const db = createAdminClient();
    const { data: c, error } = await db
      .from("warmup_campaigns")
      .select(
        "workspace_id,course_id,draft,revision,ai_issued_by,ai_expires_at",
      )
      .eq("id", id)
      .eq("ai_key_hash", hash)
      .gt("ai_expires_at", new Date().toISOString())
      .maybeSingle();
    if (error) throw error;
    if (!c?.ai_issued_by) return denied();
    const [account, member, course] = await Promise.all([
      db.auth.admin.getUserById(c.ai_issued_by),
      db
        .from("workspace_members")
        .select("role")
        .eq("workspace_id", c.workspace_id)
        .eq("user_id", c.ai_issued_by)
        .maybeSingle(),
      db
        .from("courses")
        .select("name,instructor_name,cohort,free_webinar_at")
        .eq("id", c.course_id)
        .eq("workspace_id", c.workspace_id)
        .maybeSingle(),
    ]);
    const user = account.data.user;
    if (
      !user ||
      isAccountDisabled(user) ||
      !course.data ||
      !member.data ||
      !(
        member.data.role === "marketer" ||
        hasAdminAccess(user.email, member.data.role)
      )
    )
      return denied();
    const update = (values: Record<string, unknown>) =>
      db
        .from("warmup_campaigns")
        .update(values)
        .eq("id", id)
        .eq("course_id", c.course_id)
        .eq("workspace_id", c.workspace_id)
        .eq("ai_key_hash", hash)
        .gt("ai_expires_at", new Date().toISOString());
    if (exchange || req.method === "DELETE") {
      const session = randomBytes(32).toString("hex");
      const result = await update(
        exchange
          ? { ai_key_hash: warmupHash("session", session) }
          : { ai_key_hash: null, ai_issued_by: null, ai_expires_at: null },
      )
        .select("id")
        .maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) return denied();
      const response = reply({ ok: true });
      response.cookies.set(cookie, exchange ? session : "", {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/api/v1/warmup/" + id,
        expires: exchange ? new Date(c.ai_expires_at) : new Date(0),
      });
      return response;
    }
    if (req.method === "GET")
      return reply({
        course: course.data,
        draft: c.draft,
        revision: c.revision,
        expires: c.ai_expires_at,
      });
    const body = await req.json().catch(() => null);
    const conflict = () =>
      reply(
        {
          error:
            "다른 곳에서 수정했거나 연결이 종료되었습니다. 최신 초안을 다시 열어 주세요.",
        },
        409,
      );
    if (body?.revision !== c.revision) return conflict();
    let draft;
    try {
      draft = validateAiDraft(body.draft, c.draft);
    } catch (e) {
      return reply({ error: (e as Error).message }, 400);
    }
    const result = await update({
      draft,
      revision: c.revision + 1,
      updated_at: new Date().toISOString(),
    })
      .eq("revision", c.revision)
      .select("revision")
      .maybeSingle();
    if (result.error) throw result.error;
    return result.data
      ? reply({ revision: result.data.revision, draft })
      : conflict();
  } catch {
    return reply({ error: "챌린지 초안을 처리하지 못했습니다." }, 500);
  }
}
export { handle as POST, handle as GET, handle as PATCH, handle as DELETE };
