// Standalone smoke test. All I/O is replaced before the admin route is loaded.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("tsx/cjs");
function stub(path, exports) {
  require.cache[require.resolve(path)] = { loaded: true, exports };
}
globalThis.fetch = async () => { throw Error("Unexpected external request"); };
stub("server-only", {});
stub("workflow/api", { start: assert.fail });
stub("../src/workflows/email-nurturing.ts", { emailNurturing: assert.fail });
const courseId = randomUUID();
const user = { id: randomUUID(), email: "admin@example.invalid" };
const course = {
  id: courseId, workspace_id: randomUUID(), name: "특강", instructor_name: "강사",
  free_webinar_at: new Date(Date.now() + 86400000).toISOString(),
};
const settings = { paused: true, chat: "https://example.org/chat", application: "https://example.org/info" };
const templates = [];
const campaigns = [];
const snapshots = [];
const samples = [];
const series = [];
let live = false;
stub("../src/lib/email-nurturing/ses.ts", {
  origin: () => "https://example.invalid",
  live: () => live,
  configured: () => true,
  sendMail: async (to, mail, tag) => {
    if (tag) {
      assert.match(tag,/^test-[a-f0-9-]{36}$/);
      assert.ok(mail.unsubscribe.includes("/"+tag+"/unsubscribe"));
      series.push({to,subject:mail.subject});
      return;
    }
    assert.equal(to, user.email);
    samples.push(mail);
  },
});
const admin = {
  rpc(name, args) {
    assert.equal(name,"reserve_email_test");
    assert.equal(args.p_email,"resumet@gmail.com");
    return {data:"ok"};
  },
  auth: { admin: { getUserById: async () => ({ data: { user: { ...user, email_confirmed_at: "verified" } } }) } },
  from(table) {
    const rows = {
      workspace_members: [{ role: "admin" }],
      email_settings: [settings],
      email_domain_policy: [{ domains: ["kakao.com","daum.net","hanmail.net","nate.com"] }],
      email_consents: [],
      email_suppressions: [],
      email_test_runs: [],
      email_templates: templates,
      email_letter_snapshots: snapshots,
      email_campaigns: campaigns,
    }[table];
    assert.ok(rows);
    let matches = rows, change;
    return {
      select() { return this; },
      or() {return this;},
      limit() {return {data:[]};},
      order() { return this; },
      eq(key, value) {
        if (table === "email_templates") matches = matches.filter(row => row[key] === value);
        return this;
      },
      range() { return { data: matches }; },
      insert(row) {
        if (table==="email_test_runs") return {data:null};
        if(table==="email_letter_snapshots"){matches=[{id:randomUUID(),...row}];snapshots.push(matches[0]);return this;}
        assert.equal(table, "email_templates");
        const next = { ...row, id: randomUUID() };
        templates.push(next);
        matches = [next];
        return this;
      },
      update(row) { change = row; return this; },
      upsert(row,options) {
        if (table === "email_settings" && !options?.ignoreDuplicates) Object.assign(settings,row);
        if (table === "email_campaigns") campaigns.push(structuredClone(row));
        return { data: null };
      },
      single() {
        if (change && matches.length) Object.assign(matches[0], change);
        return { data: structuredClone(matches[0] || null) };
      },
      maybeSingle() { return this.single(); },
    };
  },
};
stub("../src/lib/free-students/server.ts", {
  FreeStudentsError: class extends Error {
    constructor(message, status) { super(message); this.status = status; }
  },
  authorizeFreeStudents: async () => ({ admin, course, user, memberRole: "admin" }),
  loadFreeStudents: async () => null,
});
const { POST } = require("../src/app/api/email-nurturing/[courseId]/route.ts");
async function post(body, status = 200) {
  const response = await POST(new Request("https://example.invalid/api/email-nurturing/" + courseId, {
    method: "POST", headers: { origin: "https://example.invalid", "content-type": "application/json" },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ courseId }) });
  const json = await response.json();
  assert.equal(response.status, status, JSON.stringify(json));
  return json;
}
const schedule = { step: "welcome_nurture", delayMinutes: 25, days: 0, time: "10:00:00" };
const content = { subject: "환영합니다", preview: "강사 소개", body: "{{name}}님 [버튼:단톡방]({{group_chat_link}})" };
const save = { action: "save", schedule, content };
await post({ ...save, schedule: { step: "welcome", days: 0, time: "10:00:00" } }, 400);
const { id, template } = await post(save);
const share = {action:"share-letter",id,version:template.updated_at,confirmed:true};
const shared=await post(share);
assert.ok(shared.url.endsWith("/letter/"+snapshots[0].id));
assert.match(snapshots[0].html,/수강생님/);
assert.doesNotMatch(snapshots[0].html,/\/unsubscribe|\/open"/);
await post({...share,version:"2020-01-01T00:00:00Z"},400);
const { welcome, approvedReceipt } = require("../src/lib/email-nurturing/model.ts");
const receipt = await post({ action: "preview", content: welcome, step: "welcome" });
assert.ok(!receipt.subject.startsWith("(광고)"));
const promotion = await post({ action: "preview", content: welcome, step: "welcome_nurture" });
assert.ok(promotion.subject.startsWith("(광고)"));
assert.equal(samples.length, 0);
const approve = { action: "approve", id, version: template.updated_at, ...schedule, confirmed: true, requestId: randomUUID(), revision: null };
await post(approve, 400);
live = true;
await post(approve, 400);
await post({ action: "test", id, version: template.updated_at });
assert.equal(samples.length, 1);
assert.equal(samples[0].subject, "(광고) 환영합니다");
const options={action:"settings",paused:true,chat:settings.chat,application:settings.application};
await post({...options,button_color:"#abcd"},400);
await post({...options,highlight_color:"invalid"},400);
await post({...options,button_color:"#2653BC",highlight_color:"#ffeeaa"});
await post(options);
assert.equal(settings.button_color,"#2653bc");
assert.equal(settings.highlight_color,"#ffeeaa");
assert.match((await post(approve,400)).error,/테스트 이메일/);
assert.match((await post({action:"preview",step:"welcome_nurture",content})).html,/#2653bc/);
await post({...options,button_color:"#d6f25b",highlight_color:"#ffd09a"});
await post({ ...approve, delayMinutes: 1 }, 400);
assert.equal(campaigns.length, 0);
await post(approve);
assert.equal(campaigns.length, 1);
assert.equal(campaigns[0].delay_minutes, 25);
assert.equal(campaigns[0].step, "welcome_nurture");
for (const field of ["days", "at_time", "due"]) assert.equal(campaigns[0][field], null);
assert.equal(settings.paused, true);
await post({ ...save, id, version: template.updated_at, content: { ...content, subject: "수정 초안" } });
await post(approve, 409);
assert.equal(campaigns[0].content.subject, "환영합니다");
assert.equal(campaigns.length, 1);
const instant = { step: "welcome", days: 0, time: "10:00:00" };
const custom = { ...welcome, subject: "신청이 접수되었습니다", preview: "참여 일정 안내" };
const draft = await post({ ...save, schedule: instant, content: custom });
const activate = { ...approve, ...instant, delayMinutes: undefined, id: draft.id, version: draft.template.updated_at };
assert.ok(approvedReceipt(welcome));
assert.ok(!approvedReceipt(custom));
await post({ ...activate, receiptConfirmed: true }, 400);
await post({ action: "test", id: draft.id, version: activate.version });
assert.equal(samples.at(-1).subject, custom.subject);
await post(activate, 400);
await post({ ...activate, step: "1", days: 1 }, 400);
await post({ ...activate, receiptConfirmed: true });
assert.ok(approvedReceipt(campaigns[1].content));
assert.equal(campaigns[1].content.subject, custom.subject);
assert.equal(campaigns[1].step, "welcome");
assert.ok(!approvedReceipt({ ...campaigns[1].content, body: "할인 쿠폰" }));
await post({ ...save, schedule: instant, id: draft.id, version: activate.version, content: welcome });
await post({ ...activate, receiptConfirmed: true }, 409);
assert.equal(campaigns[1].content.subject, custom.subject);
console.log("관리자 모의 테스트, 지연 변경·이전 버전 차단, 승인본 보존 확인");
const {testSeries,stages,seriesTestAddress} = require("../src/lib/email-nurturing/model.ts");
for (const step of stages.slice(2)) templates.unshift({...templates[0],id:randomUUID(),draft_schedule:{step,days:Number(step)||0}});
templates.push({...templates[0],id:randomUUID(),draft_schedule:null}, {...templates[0],id:randomUUID()});
const plan = testSeries(templates);
assert.deepEqual(plan.map(p=>p.step),stages);
const batch = {action:"test-series",email:seriesTestAddress,confirmed:true,
  drafts:plan.map(({draft})=>({id:draft.id,version:draft.updated_at}))};
await post({...batch,email:"other@example.org"},400);
await post({...batch,drafts:batch.drafts.slice(1)},409);
assert.equal(series.length,0);
assert.equal((await post(batch)).sent,"9");
assert.deepEqual(series.map(s=>s.to),Array(9).fill("resumet@gmail.com"));
assert.ok(series.every((s,i)=>s.subject.startsWith("["+(i+1)+"/9 "+plan[i].label+"]")));
assert.equal(campaigns.length,2);
console.log("고정 주소와 9단계 순차 모의 발송 검증 통과");

// The webinar is tomorrow. A D-7 approval must keep its original date, not trigger a send.
const lateSchedule = { step:"7", days:7, time:"10:00:00" };
const late = await post({ ...save, schedule:lateSchedule });
const lateApprove = { ...approve,...lateSchedule,delayMinutes:undefined,id:late.id,version:late.template.updated_at };
await post(lateApprove,400);
await post({action:"test",id:late.id,version:late.template.updated_at});
const beforeApproval = Date.now();
await post(lateApprove);
const activated = campaigns.at(-1);
assert.equal(activated.enabled,true);
assert.equal(activated.step,"7");
assert.equal(activated.days,7);
assert.equal(activated.at_time,"10:00:00");
assert.equal(activated.due,null);
assert.ok(Date.parse(activated.activated)>=beforeApproval);
assert.match((await post({...lateApprove,step:"manual",due:new Date(Date.now()-60000).toISOString()},400)).error,/현재부터/);

const kstToday = new Date(Date.now()+9*3600000).toISOString().slice(0,10);
course.free_webinar_at = kstToday + "T19:30:00+09:00";
for (const [step,time] of [["0","10:00:00"],["0-pm","19:00:00"]]) {
  const day = {step,days:0,time};
  const saved = await post({...save,schedule:day});
  await post({action:"test",id:saved.id,version:saved.template.updated_at});
  await post({...lateApprove,...day,id:saved.id,version:saved.template.updated_at});
  assert.equal(campaigns.at(-1).at_time,time);
}
console.log("지난 단계 승인, 수동 과거 예약 차단, 당일 일정 보존 검증 통과");
