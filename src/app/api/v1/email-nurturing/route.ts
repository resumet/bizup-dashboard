import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAccountDisabled } from "@/lib/admin/account-status";
import { hasAdminAccess } from "@/lib/admin/access";
import {
  dayTime,
  stageName,
  stages,
  welcome,
  labels,
} from "@/lib/email-nurturing/model";
import { setupBatch } from "@/lib/email-nurturing/setup";
import { renderMail } from "@/lib/email-nurturing/render";
import { origin } from "@/lib/email-nurturing/ses";

const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const invalid = () =>
  reply({ error: "유효한 강의 설정 키가 필요합니다." }, 401);

async function handle(request: Request) {
  const token = /^Bearer (bzemail_[0-9a-f]{64})$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!token) return invalid();
  const hash = createHash("sha256").update(token).digest("hex");
  const db = createAdminClient();
  const key = await db
    .from("email_setup_keys")
    .select("course_id,issued_by,expires_at")
    .eq("key_hash", hash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (key.error) throw key.error;
  if (!key.data) return invalid();
  const { course_id: id, issued_by: issuer } = key.data;
  const [account, course] = await Promise.all([
    db.auth.admin.getUserById(issuer),
    db
      .from("courses")
      .select(
        "id,name,cohort,instructor_name,free_webinar_at,workspace_id,free_kakao_room_1_short_link,free_kakao_room_1_link,landing_page_link",
      )
      .eq("id", id)
      .single(),
  ]);
  const user = account.data.user;
  if (!course.data || !user || isAccountDisabled(user)) return invalid();
  const member = await db
    .from("workspace_members")
    .select("role")
    .eq("user_id", issuer)
    .eq("workspace_id", course.data.workspace_id)
    .maybeSingle();
  if (!member.data || !hasAdminAccess(user.email, member.data.role))
    return invalid();
  const c = course.data;
  const settings = await db
    .from("email_settings")
    .select("chat,application,paused")
    .eq("course_id", id)
    .maybeSingle();
  if (settings.error) throw settings.error;
  const config = settings.data ?? {
    chat: c.free_kakao_room_1_short_link || c.free_kakao_room_1_link || "",
    application: c.landing_page_link || "",
    paused: true,
  };
  if (request.method !== "PATCH") {
    const [templates, campaigns] = await Promise.all([
      db
        .from("email_templates")
        .select("content,draft_schedule,updated_at")
        .eq("course_id", id)
        .in("draft_schedule->>step", [...stages])
        .order("updated_at", { ascending: false })
        .order("id"),
      db
        .from("email_campaigns")
        .select("step,enabled")
        .eq("course_id", id)
        .in("step", [...stages]),
    ]);
    if (templates.error || campaigns.error) throw new Error();
    return reply({
      course: {
        id,
        name: c.name,
        instructor: c.instructor_name,
        cohort: c.cohort,
        webinar: c.free_webinar_at,
      },
      paused: config.paused,
      links: {
        group_chat_link: config.chat,
        application_link: config.application,
      },
      expires: key.data.expires_at,
      stages: stages.map((step, i) => {
        const t = templates.data.find(
          (row) => row.draft_schedule?.step === step,
        );
        const fixed = dayTime(step);
        return {
          step,
          label: stageName(step, t?.draft_schedule.days),
          purpose: labels[i],
          enabled: campaigns.data.some(
            (row) => row.step === step && row.enabled,
          ),
          days:
            fixed || step === "welcome"
              ? 0
              : (t?.draft_schedule.days ?? Number(step)),
          time:
            step === "welcome"
              ? undefined
              : (fixed ?? t?.draft_schedule.time.slice(0, 5) ?? "10:00"),
          version: t?.updated_at ?? null,
          content: t?.content ?? (step === "welcome" ? welcome : null),
        };
      }),
    });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "application/json 필요" }, 415);
  if (Number(request.headers.get("content-length")) > 1_000_000)
    return reply({ error: "1MB 초과" }, 413);
  const parsed = setupBatch.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return reply(
      { error: "입력값을 확인하세요.", issues: parsed.error.issues },
      400,
    );
  for (const draft of parsed.data.drafts) {
    try {
      await renderMail(
        draft.content,
        c,
        config,
        "신청자",
        origin(),
        draft.schedule.step !== "welcome",
      );
    } catch (error) {
      return reply(
        {
          step: draft.schedule.step,
          error:
            error instanceof Error && /[가-힣]/.test(error.message)
              ? error.message
              : "이메일 문구와 변수를 확인하세요.",
        },
        422,
      );
    }
  }
  const result = await db.rpc("save_email_setup", {
    p_hash: hash,
    p_course: id,
    p_drafts: parsed.data.drafts,
  });
  if (result.error?.code === "40001")
    return reply({ error: "초안이 변경되었습니다. 다시 조회하세요." }, 409);
  if (result.error?.code === "28000") return invalid();
  if (result.error) throw result.error;
  return reply({
    saved: parsed.data.drafts.map((d) => d.schedule.step),
    activated: false,
  });
}

export async function GET(request: Request) {
  try {
    return await handle(request);
  } catch {
    return reply({ error: "설정 처리에 실패했습니다." }, 500);
  }
}
export const PATCH = GET;
