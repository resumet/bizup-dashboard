import { importNurtureMarkdown } from "@/lib/email-nurturing/markdown-import";
import { excludedDomains } from "@/lib/email-nurturing/domain-policy";
import { safetyCheck } from "@/lib/email-nurturing/safety";
import { domainExcluded } from "@/lib/email-nurturing/domains";
import {fullLetterSchema,readingUrl} from "@/lib/email-nurturing/full-letter";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import { grantHash } from "@/lib/email-nurturing/ai-session";
import { start } from "workflow/api";
import { emailNurturing } from "@/workflows/email-nurturing";
import {
  authorizeFreeStudents,
  loadFreeStudents,
  FreeStudentsError,
} from "@/lib/free-students/server";
import { hasAdminAccess } from "@/lib/admin/access";
import { checked } from "@/lib/email-nurturing/worker";
import { configured, live, sendMail, origin } from "@/lib/email-nurturing/ses";
import { defaultColors, emailColors, hexPattern } from "@/lib/email-nurturing/letter-colors";
import { renderMail } from "@/lib/email-nurturing/render";
import {
  conversions,
  group,
  type Order,
} from "@/lib/email-nurturing/analytics";
import {
  contentSchema,
  seriesTestAddress,
  testSeries,
  dueAt,
  link,
  normalize,
  stages,
  validSchedule,
  validEmail,
  isDefaultReceipt,
  receiptIssue,
  maxWelcomeDelay,
  onApplication,
  type Person,
  type Settings,
  type Reaction,
  type Job,
  type Campaign,
  type Template,
} from "@/lib/email-nurturing/model";
import type { Dashboard } from "@/lib/email-nurturing/dashboard";
import { applicantTimestamp } from "@/lib/free-students/model";
export const maxDuration = 60;
type Context = { params: Promise<{ courseId: string }> };
async function access(ctx: Context) {
  const { courseId } = await ctx.params;
  const data = await authorizeFreeStudents(courseId);
  if (!hasAdminAccess(data.user.email, data.memberRole))
    throw new FreeStudentsError("관리자만 사용할 수 있습니다.", 403);
  return { ...data, courseId };
}
type Access = Awaited<ReturnType<typeof access>>;
function failure(error: unknown) {
  if (error instanceof FreeStudentsError)
    return Response.json({ error: error.message }, { status: error.status });
  const message =
    error instanceof z.ZodError
      ? "입력값과 날짜 형식을 확인하세요."
      : error instanceof Error && /[가-힣]/.test(error.message)
        ? error.message
        : "이메일 처리에 실패했습니다. DB와 발송 설정을 확인하세요.";
  return Response.json({ error: message }, { status: 400 });
}
async function settings({
  admin,
  courseId,
  course,
}: Access): Promise<Settings> {
  return (
    checked(
      await admin
        .from("email_settings")
        .select("chat,application,paused,highlight_color,button_color,sync_by,synced_at,sync_error")
        .eq("course_id", courseId)
        .maybeSingle(),
    ) ?? {
      chat:
        course.free_kakao_room_1_short_link ||
        course.free_kakao_room_1_link ||
        "",
      application: course.landing_page_link || "",
      paused: true,
    }
  );
}
async function all<T>(
  fetchPage: (
    from: number,
    to: number,
    options: { count?: "exact" },
  ) => PromiseLike<{
    data: unknown[] | null;
    count?: number | null;
    error: { message: string } | null;
  }>,
) {
  const first = await fetchPage(0, 999, { count: "exact" });
  const rows = checked(first) as T[];
  if (first.count == null) {
    while (rows.length && rows.length % 1000 === 0) {
      const page = checked(await fetchPage(rows.length, rows.length + 999, {})) as T[];
      rows.push(...page);
      if (page.length < 1000) break;
    }
    return rows;
  }
  const size = rows.length;
  if (!size) return rows;
  for (let start = size; start < first.count; start += size * 3) {
    const batch = [];
    for (let i = start; i < first.count && i < start + size * 3; i += size)
      batch.push(fetchPage(i, i + size - 1, {}));
    for (const result of await Promise.all(batch)) rows.push(...checked(result) as T[]);
  }
  return rows;
}
async function audience(access: Access) {
  const { admin, courseId } = access;
  const [snapshot, consents, suppressed, domains, holds] = await Promise.all([
    loadFreeStudents(admin, courseId),
    all<{ email: string }>((a, b, options) =>
      admin
        .from("email_consents")
        .select("email", options)
        .eq("course_id", courseId)
        .order("id")
        .range(a, b),
    ),
    all<{ email: string; reason: string }>((a, b, options) =>
      admin
        .from("email_suppressions")
        .select("email,reason", options)
        .order("email")
        .range(a, b),
    ),
    excludedDomains(admin),
    all<{email:string}>((a,b,options) =>
      admin.from("email_account_holds").select("email",options).order("email").range(a,b)),
  ]);
  const held = new Set(holds.map(row => row.email));
  const yes = new Set(consents.map((c) => c.email)),
    blocked = new Map(suppressed.map((s) => [s.email, s.reason]));
  const rows = (snapshot?.rows ?? []) as Person[];
  const byEmail = group(rows, (p) => normalize(p.email));
  const people = rows.map((p) => {
    const email = normalize(p.email),
      consent = yes.has(email);
    const reason = !validEmail(email)
      ? "주소 확인"
      : domainExcluded(email, domains)
        ? "도메인 제외"
      : byEmail.get(email)?.length !== 1
        ? "중복 주소"
        : blocked.has(email)
          ? "차단 · " + blocked.get(email)
          : held.has(email)
            ? "보류 · 발신 계정 중지"
          : !applicantTimestamp(p.appliedAt ?? null)
            ? "신청일 미확인"
            : !consent
              ? "동의 미확인"
              : "";
    return {
      username: p.username,
      email,
      phone: p.phone,
      appliedAt: p.appliedAt,
      customerId: p.customerId,
      applicantId: p.applicantId,
      consent,
      reason,
      eligible: !reason,
    };
  });
  return { people, revision: snapshot?.search_revision ?? null };
}
// Stream in bounded chunks so long campaign histories do not become one
// buffered serverless response. Only the authenticated workspace admin reads it.
function dashboardResponse(data: Dashboard) {
  const encoder = new TextEncoder();
  function* chunks() {
    const { people, jobs, events, ...summary } = data;
    yield JSON.stringify(summary).slice(0, -1);
    for (const [key, rows] of Object.entries({ people, jobs, events })) {
      yield ',"' + key + '":[';
      for (let i = 0; i < rows.length; i += 250)
        yield (
          (i ? "," : "") + JSON.stringify(rows.slice(i, i + 250)).slice(1, -1)
        );
      yield "]";
    }
    yield "}";
  }
  const values = chunks();
  return new Response(
    new ReadableStream({
      pull(controller) {
        const part = values.next();
        if (part.done) controller.close();
        else controller.enqueue(encoder.encode(part.value));
      },
    }),
    {
      headers: {
        "Cache-Control": "private,no-store",
        "Content-Type": "application/json; charset=utf-8",
      },
    },
  );
}
export async function GET(request: Request, ctx: Context) {
  try {
    const auth = await access(ctx);
    const { admin, courseId, course, user } = auth;
    const job = new URL(request.url).searchParams.get("job");
    if (job) {
      const snapshot = checked(
        await admin
          .from("email_jobs")
          .select("sent_body")
          .eq("course_id", courseId)
          .eq("id", z.uuid().parse(job))
          .maybeSingle(),
      );
      if (!snapshot)
        throw new FreeStudentsError("발송 내역을 찾을 수 없습니다.", 404);
      return Response.json(snapshot, {
        headers: { "Cache-Control": "private,no-store" },
      });
    }
    const [config, aud, templates, campaigns, jobs, events, orders] =
      await Promise.all([
        settings(auth),
        audience(auth),
        all<Template>((a, b) =>
          admin
            .from("email_templates")
            .select("id,content,tested,draft_schedule,updated_at")
            .eq("course_id", courseId)
            .order("updated_at", { ascending: false })
            .order("id")
            .range(a, b),
        ),
        all<Campaign>((a, b) =>
          admin
            .from("email_campaigns")
            .select("id,step,content,template_id,days,at_time,delay_minutes,due,enabled,activated")
            .eq("course_id", courseId)
            .order("id")
            .range(a, b),
        ),
        all<Job>((a, b, options) =>
          admin
            .from("email_jobs")
            .select(
              "id,campaign_id,applicant,email,due,sent_at,status,error,ses_id,template_id,content_title,sent_subject",
              options,
            )
            .eq("course_id", courseId)
            .order("id")
            .range(a, b),
        ),
        all<Reaction>((a, b, options) =>
          admin
            .from("email_events")
            .select(
              "id,job_id,occurred_at,kind,link,email_jobs!inner(course_id)", options,
            )
            .eq("email_jobs.course_id", courseId)
            .order("id")
            .range(a, b),
        ),
        all<Order>((a, b) =>
          admin
            .from("course_orders")
            .select(
              "record_key,email,phone,payment_method,payment_amount,refund_amount,current_amount,status,payment_date,payment_completed_at,ad_media,inflow_type",
            )
            .eq("course_id", courseId)
            .order("id")
            .range(a, b),
        ),
      ]);
    const sales = conversions(aud.people, orders, jobs, events);
    const stopped = (await safetyCheck()) !== "allow";
    const windowCounts = checked(await admin.rpc("email_window_counts").single()) as { sent: number; hard: number };
    return dashboardResponse({
      windowCounts,
      course,
      settings: config,
      revision: aud.revision,
      people: aud.people.map(
        ({ username, email, appliedAt, eligible, consent, reason }) => ({
          username,
          email,
          appliedAt,
          eligible,
          consent,
          reason,
        }),
      ),
      templates,
      campaigns,
      jobs,
      events,
      sales,
      stopped,
      configured: configured() && !stopped,
      live: live() && !stopped,
      testEmail: user.email || "",
    } satisfies Dashboard);
  } catch (e) {
    return failure(e);
  }
}
const delay = z.number().int().min(0).max(maxWelcomeDelay).optional();
const schema = z.discriminatedUnion("action", [
  z.object({action:z.literal("import-md"),source:z.string().max(512000),versions:z.record(z.enum(stages),z.iso.datetime({offset:true}).nullable())}),
  z.object({ action: z.literal("issue-ai-link") }),
  z.object({ action: z.literal("revoke-ai-link") }),
  z.object({
    action: z.literal("settings"),
    chat: z.string().max(2000),
    application: z.string().max(2000),
    paused: z.boolean(),
    highlight_color: z.string().regex(hexPattern).toLowerCase().optional(),
    button_color: z.string().regex(hexPattern).toLowerCase().optional(),
    sync: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("save"),
    schedule: z
      .object({
        step: z.enum(stages),
        days: z.number().int().min(0).max(365),
        time: z.iso.time(),
        delayMinutes: delay,
      })
      .optional(),
    id: z.uuid().optional(),
    version: z.iso.datetime({ offset: true }).optional(),
    content: contentSchema,
  }),
  z.object({action:z.literal("letters")}),
  z.object({action:z.literal("save-letter"),id:z.uuid().optional(),version:z.iso.datetime({offset:true}).optional(),draft:fullLetterSchema}),
  z.object({action:z.literal("publish-letter"),id:z.uuid(),version:z.iso.datetime({offset:true}),live:z.boolean()}),
  z.object({ action: z.literal("share-letter"), id:z.uuid(), version:z.iso.datetime({offset:true}), confirmed:z.literal(true) }),
  z.object({ action: z.literal("preview"), step: z.enum([...stages, "manual"]).optional(), content: contentSchema }),
  z.object({ action: z.literal("test"), id: z.uuid(), version: z.iso.datetime({ offset: true }).optional() }),
  z.object({ action: z.literal("test-status"), email: z.string().trim().toLowerCase().pipe(z.email().max(254)) }),
  z.object({ action: z.literal("test-reset"), email: z.string().trim().toLowerCase().pipe(z.email().max(254)), confirmed: z.literal(true) }),
  z.object({ action: z.literal("test-send"), email: z.string().trim().toLowerCase().pipe(z.email().max(254)), confirmed: z.literal(true), id: z.uuid(), version: z.iso.datetime({offset:true}) }),
  z.object({
    action: z.literal("test-series"), email: z.literal(seriesTestAddress), confirmed: z.literal(true),
    drafts: z.array(z.object({id:z.uuid(),version:z.iso.datetime({offset:true})})).min(1).max(stages.length),
  }),
  z.object({ action: z.literal("disable"), id: z.uuid() }),
  z.object({
    action: z.literal("consent"),
    source: z.string().trim().min(1).max(200),
    version: z.string().trim().min(1).max(100),
    revision: z.uuid(),
    emails: z.array(z.email()).optional(),
  }),
  z.object({
    action: z.literal("approve"),
    version: z.iso.datetime({ offset: true }).optional(),
    id: z.uuid(),
    requestId: z.uuid(),
    recipients: z.array(z.string().trim().toLowerCase().max(320)).min(1).max(30000).optional(),
    step: z.enum([...stages, "manual"]),
    days: z.number().int().min(0).max(365),
    time: z.iso.time(),
    delayMinutes: delay,
    due: z.iso.datetime().optional(),
    revision: z.uuid().nullable(),
    confirmed: z.literal(true),
    receiptConfirmed: z.literal(true).optional(),
  }),
]);
export async function POST(request: Request, ctx: Context) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin)
      throw new FreeStudentsError("요청 출처를 확인하세요.", 403);
    const auth = await access(ctx);
    const { admin, courseId, course, user } = auth;
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const file = (await request.formData()).get("image");
      if (
        !(file instanceof File) ||
        file.size > 3 * 1024 * 1024 ||
        !["image/png", "image/jpeg", "image/webp"].includes(file.type)
      )
        throw new Error("3MB 이하 PNG, JPEG, WebP를 선택하세요.");
      const storage = admin.storage.from("course-document-images");
      const path =
        "email/" +
        courseId +
        "/" +
        crypto.randomUUID() +
        "." +
        file.type.split("/")[1];
      checked(await storage.upload(path, file, { contentType: file.type }));
      const url = storage.getPublicUrl(path).data.publicUrl;
      if (!(await fetch(url, { method: "HEAD", cache: "no-store" })).ok)
        throw new Error("이미지 공개 주소에 접근할 수 없습니다.");
      return Response.json({ url });
    }
    const input = schema.parse(await request.json());
    if ((input.action === "approve" || input.action === "test" || input.action === "test-send" ||
      input.action === "test-series" || (input.action === "settings" && !input.paused)) &&
      (await safetyCheck()) !== "allow") throw new Error("전체 이메일 발송이 중지되었습니다.");
    const ok = () => Response.json({ ok: true });
    if (input.action === "import-md") {
      const { drafts } = importNurtureMarkdown(input.source, course.free_webinar_at, input.versions);
      const result = await admin.rpc("import_email_nurture_drafts", { p_course: courseId, p_drafts: drafts });
      if (result.error?.code === "40001") throw new FreeStudentsError("초안이 변경되었습니다. 새로고침 후 다시 확인하세요.", 409);
      return Response.json({ templates: checked(result) });
    }
    if (input.action === "test-status" || input.action === "test-reset") {
      const scope = {admin_id:user.id,course_id:courseId,email:input.email};
      if (input.action === "test-reset") {
        const blocked = checked(await admin.from("email_test_runs").select("id").match(scope)
          .is("reset_at",null).not("unsubscribed_at","is",null).limit(1));
        if (!blocked?.length) throw new Error("초기화할 테스트 수신거부가 없습니다.");
        checked(await admin.from("email_test_runs").update({reset_at:new Date().toISOString()}).match(scope).is("reset_at",null));
      }
      const run = checked(await admin.from("email_test_runs")
        .select("created_at,accepted_at,delivered_at,opened_at,clicked_at,unsubscribed_at,reset_at,failure")
        .match(scope).order("created_at",{ascending:false}).limit(1).maybeSingle());
      const blocked = checked(await admin.from("email_test_runs").select("unsubscribed_at").match(scope)
        .is("reset_at",null).not("unsubscribed_at","is",null).limit(1).maybeSingle());
      const customer = checked(await admin.from("email_suppressions").select("reason").eq("email",input.email).maybeSingle());
      return Response.json({run, blocked:blocked?.unsubscribed_at, customer:customer?.reason});
    }
    if (input.action === "issue-ai-link" || input.action === "revoke-ai-link") {
      const table = admin.from("email_setup_keys");
      if (input.action === "revoke-ai-link") {
        checked(await table.delete().eq("course_id", courseId));
        return ok();
      }
      const ticket = randomBytes(32).toString("hex");
      const expires = new Date(Date.now() + 86400000).toISOString();
      checked(await table.upsert({
        course_id: courseId, issued_by: user.id, expires_at: expires,
        key_hash: grantHash("ticket", ticket),
      }));
      return Response.json({ path: `/email-ai/${courseId}#${ticket}`, expires }, { headers: { "Cache-Control": "no-store" } });
    }
    const schedule = input.action === "save" ? input.schedule :
      input.action === "approve" && input.step !== "manual" ? input : null;
    if (schedule && !validSchedule(schedule))
      throw new Error("발송 일정을 확인하세요. D-12일과 D-10일은 제외되며 당일은 오전 10시와 오후 7시만 가능합니다.");
    if (input.action === "settings") {
      if (
        input.sync &&
        !course.landing_page_link?.trim() &&
        !course.google_landing_page_link?.trim()
      )
        throw new Error("강의에 무료 랜딩페이지를 먼저 등록하세요.");
      checked(
        await admin.from("email_settings").upsert({
          course_id: courseId,
          chat: input.chat ? link(input.chat) : "",
          application: input.application ? link(input.application) : "",
          paused: input.paused,
          ...(input.highlight_color && { highlight_color: input.highlight_color }),
          ...(input.button_color && { button_color: input.button_color }),
          ...(input.sync === undefined
            ? {}
            : {
                sync_by: input.sync ? user.id : null,
                sync_error: null,
                sync_started: null,
                synced_at: null,
              }),
        }),
      );
      return ok();
    }
    if (input.action === "disable") {
      checked(
        await admin
          .from("email_campaigns")
          .update({ enabled: false })
          .eq("course_id", courseId)
          .eq("id", input.id)
          .select("id")
          .single(),
      );
      return ok();
    }
    if (input.action === "save") {
      const issue = input.schedule?.step === "welcome" && receiptIssue(input.content);
      if (issue) throw new Error(issue);
      const row = {
        content: input.content,
        ...(input.schedule ? { draft_schedule: input.schedule } : {}),
        tested: null,
        updated_at: new Date().toISOString(),
      };
      const table = admin.from("email_templates");
      const write = input.id
        ? table.update(row).eq("id", input.id).eq("course_id", courseId)
        : table.insert({ ...row, course_id: courseId });
      if (input.id && input.version) write.eq("updated_at", input.version);
      const result = checked(await write.select("id,content,tested,draft_schedule,updated_at").maybeSingle());
      if (!result) throw new FreeStudentsError("초안이 변경되었습니다. 새로고침 후 확인하세요.", 409);
      return Response.json({ id: result.id, template: result });
    }
    if(input.action==="letters" || input.action==="save-letter" || input.action==="publish-letter"){
      const table = admin.from("email_full_letters");
      if(input.action==="letters"){
        const data=checked(await table.select("id,draft,updated_at,live:published->>title").eq("course_id",courseId).order("updated_at",{ascending:false}));
        return Response.json({letters:(data??[]).map(item=>({...item,live:!!item.live}))});
      }
      const meta={updated_by:user.id,updated_at:new Date().toISOString()};
      const scope="id,updated_at";
      if(input.action==="save-letter"){
        const row={...meta,draft:input.draft};
        const write=input.id?table.update(row).eq("course_id",courseId).eq("id",input.id).eq("updated_at",input.version||""):table.insert({...row,course_id:courseId});
        const saved=checked(await write.select(scope).maybeSingle());
        if(!saved) throw new Error("레터가 변경되었습니다. 다시 열어 주세요.");
        return Response.json(saved);
      }
      const prior=checked(await table.select("draft").eq("course_id",courseId).eq("id",input.id).eq("updated_at",input.version).maybeSingle());
      if(!prior) throw new Error("레터가 변경되었습니다. 다시 열어 주세요.");
      const draft=fullLetterSchema.parse(prior.draft);
      if(input.live && (!draft.signup || !draft.content.length)) throw new Error("본문과 무료강의 신청 주소를 저장하세요.");
      const saved=checked(await table.update({...meta,published:input.live?draft:null}).eq("course_id",courseId).eq("id",input.id).eq("updated_at",input.version).select(scope).maybeSingle());
      if(!saved) throw new Error("다시 열어 주세요.");
      return Response.json({...saved,url:readingUrl(origin(),saved.id)});
    }
    const config = await settings(auth);
    if (input.action === "share-letter") {
      const draft = checked(await admin.from("email_templates").select("content")
        .eq("course_id",courseId).eq("id",input.id).eq("updated_at",input.version).maybeSingle());
      if (!draft) throw new Error("저장된 레터가 변경되었습니다. 새로고침 후 확인하세요.");
      const content = contentSchema.parse(draft.content);
      if (/\{\{unsubscribe_link\}\}|\/api\/email-public\/(?!letter\/)/i.test(JSON.stringify(content)))
        throw new Error("개인별 발송 링크가 포함된 레터는 공유할 수 없습니다.");
      const {html} = await renderMail(content,course,config,"수강생",origin(),false,undefined,true);
      const snapshot = checked(await admin.from("email_letter_snapshots")
        .insert({course_id:courseId,template_id:input.id,created_by:user.id,html}).select("id").single());
      if (!snapshot) throw new Error("레터를 저장하지 못했습니다.");
      return Response.json({url:new URL("/api/email-public/letter/"+snapshot.id,origin()).href});
    }
    if (input.action === "test-send" || input.action === "test-series") {
      if (!live()) throw new Error("운영 발송이 비활성화되어 있습니다.");
      const drafts = await all<Template>((a,b)=>admin.from("email_templates")
        .select("id,content,draft_schedule,updated_at").eq("course_id",courseId)
        .order("updated_at",{ascending:false}).order("id").range(a,b));
      const expected = input.action === "test-series" ? input.drafts : [input];
      const plan = input.action === "test-series" ? testSeries(drafts)
        : drafts.filter(t=>t.id===input.id).map(draft=>({draft,label:"단일 테스트"}));
      if (plan.length !== expected.length || plan.some(({draft},i)=>
        draft.id !== expected[i].id || draft.updated_at !== expected[i].version))
        throw new FreeStudentsError("저장된 초안이 변경되었습니다. 새로고침 후 다시 확인하세요.",409);
      // Validate every message before making the first SES request.
      const messages = await Promise.all(plan.map(async ({draft,label},i)=>{
        const receipt = draft.draft_schedule?.step === "welcome";
        const issue = receipt && receiptIssue(draft.content);
        if (issue) throw new Error(label+" · "+issue);
        if (!draft.content.subject.trim() || !draft.content.body.trim()) throw new Error(label+" 제목과 본문을 확인하세요.");
        const token = crypto.randomUUID();
        const mail = await renderMail(draft.content,course,config,"테스트 수신자",origin(),!receipt,"test-"+token);
        if (input.action === "test-series") mail.subject = "["+(i+1)+"/"+plan.length+" "+label+"] "+mail.subject;
        return {token,mail,label};
      }));
      const scope = {course_id:courseId,admin_id:user.id,email:input.email};
      let sent = 0;
      for (const {token,mail,label} of messages) {
        if (domainExcluded(input.email, await excludedDomains(admin)))
          throw new Error("도메인 제외 · 테스트 이메일을 발송할 수 없습니다.");
        if (!sent) {
          const result = checked(await admin.rpc("reserve_email_test", {
            p_id:token,p_course:courseId,p_admin:user.id,p_email:input.email,p_links:mail.links,
          }));
          if (result === "recent") throw new Error("같은 주소로는 30초 후 다시 테스트하세요.");
          if (result === "unsubscribed") throw new Error("테스트 수신거부 상태를 먼저 초기화하세요.");
          if (result !== "ok") throw new Error("수신거부·반송·신고로 차단된 주소입니다.");
        } else {
          await new Promise(resolve=>setTimeout(resolve,1000));
          const stopped = checked(await admin.from("email_test_runs").select("id")
            .eq("email",input.email).or("failure.in.(complained,bounced),and(unsubscribed_at.not.is.null,reset_at.is.null,course_id.eq."+courseId+",admin_id.eq."+user.id+")").limit(1));
          const suppressed = checked(await admin.from("email_suppressions").select("email").eq("email",input.email).limit(1));
          if (stopped?.length || suppressed?.length) throw new Error(sent+"통 발송 후 수신 차단으로 중단했습니다.");
          checked(await admin.from("email_test_runs").insert({...scope,id:token,links:mail.links}));
        }
        try {
          await sendMail(input.email,mail,"test-"+token);
        } catch {
          await admin.from("email_test_runs").update({failure:"unknown"}).eq("id",token).is("failure",null).is("accepted_at",null);
          throw new Error(sent+"통 접수 후 "+label+" 발송 결과를 확인하지 못했습니다. 재발송 전 수신함을 확인하세요.");
        }
        sent++;
        checked(await admin.from("email_test_runs").update({accepted_at:new Date().toISOString()}).eq("id",token));
      }
      return Response.json({sent:String(sent)});
    }
    const aud = await audience(auth);
    if ("revision" in input && input.revision !== aud.revision)
      throw new Error("신청자 명단이 변경되었습니다. 새로고침하세요.");
    if (input.action === "consent") {
      const selected = input.emails
        ? new Set(input.emails.map(normalize))
        : null;
      const records = aud.people
        .filter(
          (p) =>
            p.reason === "동의 미확인" && (!selected || selected.has(p.email)),
        )
        .map((p) => ({
          course_id: courseId,
          email: p.email,
          source: input.source,
          version: input.version,
          granted_at: new Date(
            applicantTimestamp(p.appliedAt ?? null)!,
          ).toISOString(),
          recorded_by: user.id,
        }));
      if (!records.length) throw new Error("등록할 동의 내역이 없습니다.");
      for (let i = 0; i < records.length; i += 500)
        checked(
          await admin.from("email_consents").upsert(records.slice(i, i + 500), {
            onConflict: "course_id,email,granted_at",
            ignoreDuplicates: true,
          }),
        );
      return Response.json({ count: records.length });
    }
    const sample = aud.people.find((p) => p.eligible) || aud.people[0];
    const preview = (content: Template["content"], step?: string) => {
      const issue = step === "welcome" && receiptIssue(content);
      if (issue) throw new Error(issue);
      return renderMail(
        content,
        course,
        config,
        sample?.username ?? "관리자",
        origin(),
        step !== "welcome",
      );
    };
    if (input.action === "preview")
      return Response.json(await preview(input.content, input.step));
    const template = checked(
      await admin
        .from("email_templates")
        .select("*")
        .eq("id", input.id)
        .eq("course_id", courseId)
        .single(),
    )!;
    if (input.version && template.updated_at !== input.version)
      throw new FreeStudentsError("초안이 변경되었습니다. 새로고침 후 확인하세요.", 409);
    const savedStep = template.draft_schedule?.step;
    const mail = await preview(template.content, savedStep);
    const nurture = savedStep === "welcome_nurture";
    const colors = emailColors(config);
    const hash = createHash("sha256")
      .update(
        JSON.stringify([
          template.content,
          ...(nurture ? [savedStep, template.draft_schedule.delayMinutes] : []),
          config.chat,
          config.application,
          // Preserve existing test approvals when the original palette is used.
          ...(colors.highlight_color === defaultColors.highlight_color && colors.button_color === defaultColors.button_color ? [] : [colors]),
          course.name,
          course.instructor_name,
          course.free_webinar_at,
        ]),
      )
      .digest("hex");
    if (input.action === "test") {
      const account = await admin.auth.admin.getUserById(user.id);
      if (
        !user.email ||
        !account.data.user?.email_confirmed_at ||
        account.data.user.email !== user.email
      )
        throw new Error("관리자 이메일을 확인하세요.");
      if (domainExcluded(user.email, await excludedDomains(admin)))
        throw new Error("도메인 제외 · 테스트 이메일을 발송할 수 없습니다.");
      const blocked = checked(await admin.from("email_suppressions")
        .select("reason").eq("email", normalize(user.email)).eq("reason", "bounced").limit(1));
      if (blocked?.length) throw new Error("영구 반송으로 발송이 제외된 주소입니다.");
      await sendMail(user.email, mail);
      checked(
        await admin
          .from("email_templates")
          .update({ tested: hash })
          .eq("id", template.id)
          .eq("updated_at", template.updated_at)
          .select("id")
          .single(),
      );
      return ok();
    }
    if (!live()) throw new Error("운영 발송이 비활성화되어 있습니다.");
    if (template.tested !== hash)
      throw new Error("현재 설정으로 테스트 이메일을 먼저 보내세요.");
    const manual = input.step === "manual",
      info = input.step === "welcome";
    if (nurture !== (input.step === "welcome_nurture") ||
        (nurture && input.delayMinutes !== template.draft_schedule.delayMinutes))
      throw new Error("웰컴 발송 지연 시간을 저장하고 다시 테스트하세요.");
    if ((savedStep === "welcome") !== info)
      throw new Error("신청 완료 단계에 저장한 안내문을 선택하세요.");
    const customReceipt = info && !isDefaultReceipt(template.content);
    if (customReceipt && (!input.receiptConfirmed || !input.version))
      throw new Error("최신 신청 완료 안내에 광고성 내용이 없는지 확인하세요.");
    const now = new Date().toISOString();
    const due = manual
      ? input.due || now
      : onApplication(input.step)
        ? now
        : dueAt(course.free_webinar_at, input.days, input.time);
    if (
      !course.free_webinar_at ||
      !due ||
      (manual && Date.parse(due) < Date.parse(now)) ||
      Date.parse(due) >= Date.parse(course.free_webinar_at)
    )
      throw new Error(manual ? "현재부터 웨비나 시작 전까지의 시간을 선택하세요." : "웨비나 일정과 시작 전 발송 시각을 확인하세요.");
    const selected = input.recipients && new Set(input.recipients);
    const targets = aud.people.filter(p => p.eligible && (!selected || selected.has(p.email)));
    if (selected && (!manual || selected.size !== targets.length))
      throw new Error("선택한 수신자의 발송 가능 상태가 변경되었습니다. 새로고침 후 확인하세요.");
    if (manual && !targets.length)
      throw new Error("발송 가능한 신청자가 없습니다.");
    if (
      !onApplication(input.step) && template.content.body.includes("{{name}}") &&
      targets.some((p) => !p.username?.trim())
    )
      throw new Error("이름이 없는 신청자가 있습니다.");
    checked(
      await admin
        .from("email_settings")
        .upsert({ course_id: courseId, ...config }, { ignoreDuplicates: true }),
    );
    const row = {
      course_id: courseId,
      template_id: template.id,
      content: customReceipt ? { ...template.content, receiptApproved: true } : template.content,
      step: manual ? "manual:" + input.requestId : input.step,
      recipient_filter: selected ? Object.fromEntries(targets.map(p => [p.email, true])) : null,
      days: manual || onApplication(input.step) ? null : input.days,
      at_time: manual || onApplication(input.step) ? null : input.time,
      ...(nurture ? { delay_minutes: input.delayMinutes } : {}),
      due: manual ? due : null,
      // email_enqueue only accepts schedules due at or after the approval instant.
      activated: now,
      approved_by: user.id,
      enabled: true,
      processed: null,
      revision: null,
    };
    checked(
      await admin.from("email_campaigns").upsert(row, {
        onConflict: "course_id,step",
        ignoreDuplicates: manual,
      }),
    );
    if (manual && !input.due) await start(emailNurturing, []).catch(() => null);
    return ok();
  } catch (e) {
    return failure(e);
  }
}
