import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";

// Isolated webhook test. No network, SES client or dispatch worker.
const require = createRequire(import.meta.url);
require("tsx/cjs");
const db = new PGlite();
const secret = randomUUID();
process.env.EMAIL_EVENT_SECRET = secret;
const mock = (path, exports) => {
  require.cache[require.resolve(path)] = { loaded: true, exports };
};
mock("../src/lib/email-nurturing/worker.ts", {
  checked(result) { if (result.error) throw result.error; return result.data; },
});
mock("../src/lib/supabase/admin.ts", {
  createAdminClient: () => ({
    async rpc(name, params) {
      assert.equal(name, "record_ses_bounce");
      const {p_tag,p_event,p_time,p_message,p_bounce} = params;
      await db.query("select record_ses_bounce($1,$2,$3,$4,$5)", [
        p_tag,p_event,p_time,p_message,JSON.stringify(p_bounce),
      ]);
      return { data: null };
    },
  }),
});
const { POST } = require("../src/app/api/email-public/[...parts]/route.ts");
const one = async sql => (await db.query(sql)).rows[0];
const job = randomUUID(), course = randomUUID(), template = randomUUID(), test = randomUUID();
const deliverEvent = (type, tag = job, key = type, messageId = "ses-1", auth = secret) =>
  POST(new Request("https://local.invalid/api/email-public/ses", {
    method:"POST", headers:{"x-bizup-event-key":auth},
    body: JSON.stringify({
      source:"aws.ses", id:key, time:new Date().toISOString(),
      detail:{eventType:"Bounce", mail:{messageId,tags:{job:[tag]}},
        bounce:{bounceType:type,bounceSubType:"General",bouncedRecipients:[
          type === "Permanent" ? {emailAddress:"demo@example.org",status:"5.1.1",diagnosticCode:"smtp; 550 unknown"} : {},
        ]}},
    }),
  }), {params:Promise.resolve({parts:["ses"]})});
try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create table courses(id uuid primary key,name text,instructor_name text,free_webinar_at timestamptz);
    create table course_free_students(course_id uuid,rows jsonb,search_revision uuid);
    insert into courses(id) values('${course}'); insert into auth.users values('${test}');`);
  for (const file of ["20261223093000_email_nurturing","20261231180002_email_test_runs","20270102052641_ses_bounce_details"])
    await db.exec(await readFile("supabase/migrations/"+file+".sql","utf8"));
  await db.exec(`insert into email_templates(id,course_id,content) values('${template}','${course}','{}');
    insert into email_campaigns(course_id,template_id,content,step,approved_by)
      select '${course}','${template}','{}',step,gen_random_uuid() from unnest(array['a','b']) step;
    insert into email_jobs(id,course_id,campaign_id,applicant,email,template_id,content_title,due,status,ses_id)
      select case when step='a' then '${job}'::uuid else gen_random_uuid() end,course_id,id,'demo','demo@example.org',
        template_id,'subject',now(),case when step='a' then 'accepted' else 'queued' end,
        case when step='a' then 'ses-1' end from email_campaigns;
    insert into email_test_runs(id,course_id,admin_id,email,links) values('${test}','${course}','${test}','test@example.org','[]');`);
  assert.equal((await deliverEvent("Permanent",job,"unauthorized","ses-1","wrong")).status,403);
  await assert.rejects(deliverEvent("Permanent",job,"wrong-id","unexpected"),/SES message mismatch/);
  assert.equal((await one("select count(*)::int n from email_bounce_details")).n,0);
  await deliverEvent("Transient");
  assert.equal((await one("select count(*)::int n from email_suppressions")).n,0);
  assert.equal((await one("select status from email_bounce_details")).status,null);
  for(let i=0;i<2;i++) assert.equal((await deliverEvent("Permanent")).status,204);
  assert.deepEqual(await one("select bounce_type,bounce_sub_type,status,diagnostic_code from email_bounce_details where provider_event='Permanent'"),
    {bounce_type:"Permanent",bounce_sub_type:"General",status:"5.1.1",diagnostic_code:"smtp; 550 unknown"});
  assert.equal((await one("select count(*)::int n from email_bounce_details")).n,2);
  assert.equal((await one("select count(*)::int n from email_events")).n,2);
  assert.equal((await one("select reason from email_suppressions")).reason,"bounced");
  assert.equal((await one("select status from email_jobs where error='bounced'")).status,"failed");
  await deliverEvent("Permanent","test-"+test,"test-event");
  assert.equal((await one("select count(*)::int n from email_suppressions")).n,2);
  await deliverEvent("Permanent","test","legacy-event");
  assert.equal((await one("select count(*)::int n from email_bounce_details")).n,4);
  console.log("SES bounce webhook and database checks passed (offline)");
} finally {
  await db.close();
}
