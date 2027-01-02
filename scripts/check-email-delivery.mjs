import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const require = createRequire(import.meta.url);
require("tsx/cjs");
// Standalone Node test runner. Keep React DOM's normal server renderer active.
require.cache[require.resolve("server-only")] = { loaded: true, exports: {} };
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://local.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "test-only",
  AWS_ACCESS_KEY_ID: "local",
  AWS_SECRET_ACCESS_KEY: "local",
  AWS_ENDPOINT_URL: "http://127.0.0.1:1",
  SES_FROM_EMAIL: "bizupclass@bizupclass.com",
  SES_CONFIGURATION_SET: "bizup-email",
  EMAIL_SENDER_CONTACT: "테스트",
  EMAIL_PUBLIC_ORIGIN: "https://test.invalid",
  EMAIL_EVENT_SECRET: "a".repeat(32),
  EMAIL_LIVE: "true",
  VERCEL_ENV: "production",
});
const nurture = process.argv.includes("--welcome");
const receipt = process.argv.includes("--receipt");
const total = Number(process.env.EMAIL_LOAD ? 3000 : 24);
const db = new PGlite();
const course = randomUUID(),
  template = randomUUID(),
  campaign = randomUUID();
const { SESv2Client, SendEmailCommand } = require("@aws-sdk/client-sesv2");
const accepted = new Set(),
  attempts = new Map();
SESv2Client.prototype.send = async (command) => {
  if (command instanceof require("@aws-sdk/client-sesv2").GetEmailAddressInsightsCommand)
    return { MailboxValidation: { IsValid: { ConfidenceVerdict: "HIGH" } } };
  assert.ok(command instanceof SendEmailCommand);
  const { Content, Destination, EmailTags } = command.input;
  const email = Destination.ToAddresses[0];
  const id = EmailTags[0].Value;
  attempts.set(email, (attempts.get(email) || 0) + 1);
  if (email === "1@example.org" && attempts.get(email) === 1)
    throw Object.assign(new Error(), { name: "TooManyRequestsException" });
  if (email === "2@example.org")
    throw Object.assign(new Error(), { name: "TimeoutError" });
  assert.ok(!accepted.has(email));
  assert.equal(Content.Simple.Subject.Data, receipt ? "테스트 강의 신청 접수" : "(광고) 테스트 강의");
  assert.match(Content.Simple.Body.Html.Data, /광고 이메일 수신거부/);
  assert.ok(
    Content.Simple.Body.Html.Data.includes(
      "신청자" + email.split("@")[0] + "님",
    ),
  );
  assert.match(Content.Simple.Body.Html.Data, /\/click\/0/);
  assert.match(Content.Simple.Body.Html.Data, /\/open/);
  accepted.add(email);
  return { MessageId: "mock-" + id };
};
const query = async (sql, params = []) => (await db.query(sql, params)).rows;
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  assert.equal(url.origin, "https://local.invalid");
  const path = url.pathname.split("/").pop();
  if (path === "email_safety_check") return Response.json("allow");
  const args = init?.body ? JSON.parse(init.body) : {};
  if (path === "email_test_runs") {
    const id = url.searchParams.get("id").slice(3);
    if (init.method === "PATCH") {
      const [field] = Object.keys(args);
      assert.ok(["opened_at","clicked_at","delivered_at","unsubscribed_at"].includes(field));
      await query("update email_test_runs set "+field+"=$1 where id=$2", [args[field],id]);
      return new Response(null,{status:204});
    }
    return Response.json(await query("select id,links from email_test_runs where id=$1 and reset_at is null",[id]));
  }
  if (path === "email_enqueue")
    return Response.json((await query("select email_enqueue() id"))[0].id);
  if (path === "email_claim")
    return Response.json(
      await query("select * from email_claim($1)", [args.batch_size]),
    );
  if (path === "email_begin")
    return Response.json(
      (
        await query("select email_begin($1,$2,$3,$4,$5,$6,$7) ok", [
          args.job,
          args.claim,
          JSON.stringify(args.urls),
          args.webinar,
          args.approved,
          args.subject_line,
          args.body_copy,
        ])
      )[0].ok,
    );
  if (path === "email_event") {
    await query("select email_event($1,$2,$3,$4,$5,$6)", [
      args.job,
      args.event_kind,
      args.event_time,
      args.event_key,
      args.message_id,
      args.hard,
    ]);
    return Response.json(null);
  }
  if (path === "email_jobs" && init.method === "PATCH") {
    await query(
      "update email_jobs set status=$1,error=$2,leased_until=$3 where id=$4 and status=$5",
      [
        args.status,
        args.error,
        args.leased_until ?? null,
        url.searchParams.get("id").slice(3),
        url.searchParams.get("status").slice(3),
      ],
    );
    return new Response(null, { status: 204 });
  }
  if (path === "email_jobs" && url.searchParams.has("token")) {
    const found = await query(
      "select id,links from email_jobs where token=$1",
      [url.searchParams.get("token").slice(3)],
    );
    return Response.json(found);
  }
  if (path === "email_events") {
    await query(
      "insert into email_events(id,job_id,kind,link) values ($1,$2,$3,$4)",
      [args.id || randomUUID(), args.job_id, args.kind, args.link ?? null],
    );
    return new Response(null, { status: 201 });
  }
  assert.ok(
    ["courses", "email_settings", "email_campaigns"].includes(path),
    path,
  );
  const rows = await query("select * from " + path);
  return Response.json(path === "email_campaigns" ? rows : rows[0]);
};
try {
  await db.exec(`create role anon;create role authenticated;create role service_role;
 create table courses(id uuid primary key,name text,instructor_name text,free_webinar_at timestamptz);
 create table course_free_students(course_id uuid,rows jsonb,search_revision uuid);
 insert into courses values('${course}','테스트 강의','강사',now()+interval '7 days');
 insert into course_free_students select '${course}',jsonb_agg(jsonb_build_object('email',i||'@example.org','username','신청자'||i,'appliedAt',now()-interval '5 minutes')),gen_random_uuid() from generate_series(1,${total}) i;`);
  await db.exec(
    await readFile(
      "supabase/migrations/20261223093000_email_nurturing.sql",
      "utf8",
    ),
  );
  await db.exec(await readFile("supabase/migrations/20261230152601_email_welcome_nurture.sql", "utf8"));
  await db.exec(await readFile("supabase/migrations/20270101141937_fix_email_claim_dispatch_guard.sql", "utf8"));
  await db.exec(`insert into email_settings(course_id,chat,paused) values('${course}','https://open.kakao.com/o/example',${!nurture});
 insert into email_templates(id,course_id,content) values('${template}','${course}','{}');
 insert into email_consents(course_id,email,granted_at,source,version,recorded_by) select '${course}',i||'@example.org',now()-interval '5 minutes','fixture','v1',gen_random_uuid() from generate_series(1,${total}) i;
 insert into email_campaigns(id,course_id,template_id,content,step,delay_minutes,activated,due,approved_by)
 values('${campaign}','${course}','${template}','{"subject":"{{course_name}}","preview":"안내","body":"{{name}}님 [입장]({{group_chat_link}})"}',${nurture ? "'welcome_nurture',3,now()-interval '10 minutes',null" : "'manual:1',null,now(),now()"},gen_random_uuid());`);
  if (receipt) {
    // No marketing consent is present. Only the reviewed transactional copy can be sent.
    await db.exec(`delete from email_consents;
      update email_settings set paused=false;
      update email_campaigns set step='welcome', due=null, activated=now()-interval '10 minutes',
      content=content || '{"subject":"{{course_name}} 신청 접수","receiptApproved":true}'::jsonb;`);
  }
  const { enqueue, dispatch } = require("../src/lib/email-nurturing/worker.ts");
  await enqueue();
  await enqueue();
  for (let i = 0; i < Math.ceil(total / 50) + 3; i++) {
    await db.exec(
      "update email_dispatch set available_at=now() where singleton is true;update email_jobs set leased_until=now() where status='queued' and attempts>0;",
    );
    if (!(await dispatch(50))) break;
  }
  assert.equal(accepted.size, total - 1);
  assert.equal(attempts.get("1@example.org"), 2);
  assert.equal(attempts.get("2@example.org"), 1);
  const {
    GET,
    POST,
  } = require("../src/app/api/email-public/[...parts]/route.ts");
  const [job] = await query(
    "select * from email_jobs where email='1@example.org'",
  );
  assert.equal(job.sent_subject, receipt ? "테스트 강의 신청 접수" : "(광고) 테스트 강의");
  assert.match(job.sent_body, /신청자1님/);
  assert.ok(!job.sent_body.includes(job.token));
  const ctx = (...parts) => ({ params: Promise.resolve({ parts }) });
  const req = new Request("https://test.invalid");
  const event = {
    source: "aws.ses",
    time: new Date().toISOString(),
    id: randomUUID(),
    detail: {
      eventType: "Delivery",
      mail: { messageId: job.ses_id, tags: { job: [job.id] } },
    },
  };
  const delivery = () =>
    POST(
      new Request(req, {
        method: "POST",
        headers: { "x-bizup-event-key": process.env.EMAIL_EVENT_SECRET },
        body: JSON.stringify(event),
      }),
      ctx("ses"),
    );
  assert.equal((await POST(req, ctx("ses"))).status, 403);
  const tester = randomUUID(), run = randomUUID();
  await db.exec(`create schema auth;create table auth.users(id uuid primary key);
    insert into auth.users values('${tester}');`);
  const migration = (await readdir("supabase/migrations")).find(name=>name.endsWith("_email_test_runs.sql"));
  await db.exec(await readFile("supabase/migrations/"+migration,"utf8"));
  const reserve = async () => (await query("select reserve_email_test($1,$2,$3,$4,$5) result",
    [run,course,tester,"tester@example.org",JSON.stringify(["https://example.org/test"]) ]))[0].result;
  assert.equal(await reserve(),"ok");
  assert.equal(await reserve(),"recent");
  const testToken = "test-"+run;
  event.detail.mail.tags.job=[testToken];
  assert.equal((await delivery()).status,204);
  event.detail.mail.tags.job=[job.id];
  await GET(req,ctx(testToken,"open"));
  assert.equal((await GET(req,ctx(testToken,"click","0"))).headers.get("location"),"https://example.org/test");
  await GET(req,ctx(testToken,"unsubscribe"));
  assert.equal((await query("select unsubscribed_at from email_test_runs"))[0].unsubscribed_at,null);
  await POST(req,ctx(testToken,"unsubscribe"));
  assert.equal(await reserve(),"unsubscribed");
  assert.equal((await query("select * from email_test_runs where delivered_at is not null and clicked_at is not null and opened_at is not null")).length,1);
  assert.equal((await query("select * from email_suppressions")).length,0);
  await query("update email_test_runs set reset_at=now()");
  assert.equal((await POST(req,ctx(testToken,"unsubscribe"))).status,404);
  assert.equal(await reserve(),"recent");
  assert.equal((await delivery()).status, 204);
  assert.equal((await delivery()).status, 204);
  assert.equal(
    (await GET(req, ctx(job.token, "open"))).headers.get("Content-Type"),
    "image/gif",
  );
  assert.equal(
    (await GET(req, ctx(job.token, "click", "0"))).headers.get("location"),
    "https://open.kakao.com/o/example",
  );
  assert.equal((await GET(req, ctx(job.token, "click", "5"))).status, 404);
  await GET(req, ctx(job.token, "unsubscribe"));
  assert.equal((await query("select * from email_suppressions")).length, 0);
  await POST(
    new Request(req, { method: "POST" }),
    ctx(job.token, "unsubscribe"),
  );
  assert.equal(
    (await query("select email from email_suppressions"))[0].email,
    job.email,
  );
  assert.deepEqual(
    (
      await query(
        "select kind from email_events where job_id=$1 order by kind",
        [job.id],
      )
    ).map((e) => e.kind),
    ["accepted", "click", "delivered", "open", "unsubscribed"],
  );
  assert.equal(
    (
      await query(
        "select count(*)::int n from email_jobs where status='failed'",
      )
    )[0].n,
    1,
  );
  assert.equal(
    (
      await query(
        "select count(distinct ses_id)::int n from email_jobs where sent_at is not null",
      )
    )[0].n,
    total - 1,
  );
  console.log(
    total +
      "명 발송 경로 검증 통과 · 모의 수락 " +
      accepted.size +
      "건, 한도 재시도 1건, 응답 미확인 보류 1건",
  );
} finally {
  await db.close();
}
