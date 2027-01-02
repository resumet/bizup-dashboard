import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { defaultExcludedDomains, domainExcluded, parseDomains } from "./domains";
import { emailSummary } from "./analytics";

test("대소문자와 중복을 정리하고 정확히 일치하는 도메인만 제외한다", () => {
  assert.deepEqual(parseDomains(" @KaKao.COM, kakao.com\nNATE.com"), ["kakao.com", "nate.com"]);
  assert.throws(() => parseDomains("person@example.org"));
  assert.throws(() => parseDomains("*.com"));
  assert.equal(domainExcluded(" A@NATE.COM ", defaultExcludedDomains), true);
  assert.equal(domainExcluded("a@othernate.com", defaultExcludedDomains), false);
  const summary = emailSummary([{id:"a", status:"domain_excluded", sent_at:null, email:"a@nate.com",error:null}], []);
  assert.deepEqual([summary.sent, summary.failed, summary.excluded], [0,0,1]);
});

test("도메인 정책은 예약, 신규, 재시도 이메일에 적용하고 일시정지와 기존 발송은 보존한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table email_settings(paused boolean); insert into email_settings values(true);
      create table email_jobs(email text primary key, status text constraint email_jobs_status_check
        check(status in ('queued','accepted','sending')), error text, lease uuid, leased_until timestamptz);
      insert into email_jobs(email,status) values ('a@KaKao.COM','queued'),('b@daum.net','accepted'),
        ('c@nate.com','sending'),('d@example.org','queued');`);
    const file = (await readdir("supabase/migrations")).find(f=>f.endsWith("_email_domain_policy.sql"));
    await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
    const rows = async () => (await db.query<{status:string}>("select status from email_jobs order by email")).rows.map(r=>r.status);
    assert.deepEqual((await db.query("select domains from email_domain_policy")).rows,[{domains:defaultExcludedDomains}]);
    await db.exec(`insert into email_jobs(email,status) values ('e@HANMAIL.NET','queued'),('f@daum.net','queued');
      update email_jobs set status='queued',error='retry' where email='c@nate.com';`);
    assert.deepEqual(await rows(), ["domain_excluded","accepted","domain_excluded","queued","domain_excluded","domain_excluded"]);
    const result = await db.query("update email_jobs set status='sending' where email='a@KaKao.COM' returning email");
    assert.equal(result.rows.length,0);
    await db.exec("update email_domain_policy set domains=array['example.org'] where singleton");
    assert.equal((await rows())[3],"domain_excluded");
    assert.equal((await rows())[0],"domain_excluded");
    assert.deepEqual((await db.query("select paused from email_settings")).rows,[{paused:true}]);
  } finally {
    await db.close();
  }
});
