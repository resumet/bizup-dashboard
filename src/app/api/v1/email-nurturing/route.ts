import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cookieName, grantHash } from "@/lib/email-nurturing/ai-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAccountDisabled } from "@/lib/admin/account-status";
import { hasAdminAccess } from "@/lib/admin/access";
import {
  dayTime,
  defaultWelcomeDelay,
  onApplication,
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
  reply(
    {
      error:
        "인증이 만료되었거나 이미 사용한 링크입니다. 관리자에게 새 링크를 요청하세요.",
    },
    401,
  );

async function handle(request: Request) {
  const courseId = request.headers.get("x-bizup-course");
  if (!courseId || !z.uuid().safeParse(courseId).success) return invalid();
  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    request.headers.get("origin") !== new URL(request.url).origin
  )
    return reply({ error: "요청 출처를 확인하세요." }, 403);
  const exchange = request.method === "POST";
  const cookie = cookieName(courseId);
  const token = exchange
    ? (await request.json().catch(() => null))?.ticket
    : new NextRequest(request.url, { headers: request.headers }).cookies.get(
        cookie,
      )?.value;
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token))
    return invalid();
  const hash = grantHash(exchange ? "ticket" : "session", token);
  const db = createAdminClient();
  const key = await db
    .from("email_setup_keys")
    .select("course_id,issued_by,expires_at")
    .eq("course_id", courseId)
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
  if (exchange || request.method === "DELETE") {
    const session = randomBytes(32).toString("hex");
    const table = db.from("email_setup_keys");
    // Conditional replacement consumes the ticket exactly once, including concurrent requests.
    const change = exchange
      ? table.update({ key_hash: grantHash("session", session) })
      : table.delete();
    const result = await change
      .eq("course_id", id)
      .eq("key_hash", hash)
      .gt("expires_at", new Date().toISOString())
      .select("course_id")
      .maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return invalid();
    const response = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } },
    );
    response.cookies.set(cookie, exchange ? session : "", {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/api/v1/email-nurturing",
      expires: exchange ? new Date(key.data.expires_at) : new Date(0),
    });
    return response;
  }
  const settings = await db
    .from("email_settings")
    .select("chat,application,paused,highlight_color,button_color")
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
            fixed || onApplication(step)
              ? 0
              : (t?.draft_schedule.days ?? Number(step)),
          delayMinutes: step === "welcome_nurture" ? t?.draft_schedule.delayMinutes ?? defaultWelcomeDelay : undefined,
          time:
            onApplication(step)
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
      { error: parsed.error.issues.find(issue => issue.code === "custom")?.message ?? "입력값을 확인하세요.", issues: parsed.error.issues },
      400,
    );
  // Only the administrator sets the delay. save_email_setup checks the same version under lock.
  const nurture = parsed.data.drafts.find(d => d.schedule.step === "welcome_nurture");
  if (nurture?.version) {
    const current = await db.from("email_templates").select("draft_schedule")
      .eq("course_id", id).eq("draft_schedule->>step", "welcome_nurture")
      .eq("updated_at", nurture.version).maybeSingle();
    if (current.error) throw current.error;
    if (!current.data) return reply({ error: "초안이 변경되었습니다. 다시 조회하세요." }, 409);
    nurture.schedule.delayMinutes = current.data.draft_schedule.delayMinutes ?? defaultWelcomeDelay;
  }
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
export const POST = GET;
export const DELETE = GET;
