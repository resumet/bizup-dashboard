import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { prepareDepositMessage } from "./deposit-reminder";
import { sendShoongCustomMessage } from "../shoong/client";

const template = { code: "request-deposit", name: "입금 안내", body: "#{이름}님 #{강좌명} #{은행이름} #{계좌번호} #{금액}", sendType: "lms",
  variableNames: ["이름", "강좌명", "은행이름", "계좌번호", "금액"] };
const deposit = { bank: "테스트은행", account: "000-123456", deadline: "2099-01-01T16:00:00Z" };
const order = { id: randomUUID(), status: "입금 대기", paymentAmount: 123400, memberName: "테스트", phone: "010-0000-0000", deposit };
test("미리보기와 슝 변수에 동일한 계좌 및 한국 기한을 넣고, 기한 만료·완료·모호한 연락처를 제외한다", () => {
  const ready = prepareDepositMessage(order, "강의", template);
  assert.equal(ready.message?.phone, "01000000000");
  assert.equal(ready.bindings.이름, order.memberName);
  assert.equal(ready.bindings.금액, "123,400원");
  assert.ok(ready.message?.body.includes("테스트은행 000-123456"));
  assert.ok(prepareDepositMessage({ ...order, status: "결제완료" }, "", template).error);
  assert.ok(prepareDepositMessage({ ...order, phone: order.phone + " / 010-9999-9999" }, "", template).error);
  assert.ok(prepareDepositMessage(order, "", template, Date.parse(deposit.deadline)).error);
  const split = { ...order, status: "결제완료 / 입금대기" };
  assert.match(prepareDepositMessage(split, "강의", template).error, /금액/);
  assert.equal(prepareDepositMessage(split, "강의", template, Date.now(), { 금액: "32000" }).bindings.금액, "32,000원");
  assert.equal(prepareDepositMessage(order, "강의", template, Date.now(), { 금액: "1" }).bindings.금액, "123,400원");
  const other = { ...template, code: "other", sendType: "at", body: "#{입금기한} #{링크}", variableNames: ["입금기한", "링크"] };
  assert.match(prepareDepositMessage(order, "강의", other).error, /링크/);
  assert.equal(prepareDepositMessage(order, "강의", other, Date.now(), { 링크: "링크값" }).message?.body, "2099-01-02 01:00 링크값");
});

test("슝 응답 유실 시 같은 문자를 자동 재발송하지 않는다", async t => {
  const old = { ...process.env };
  Object.assign(process.env, { SHOONG_API_KEY: "test", SHOONG_SENDER_KEY: "test", SHOONG_CALLBACK_NUMBER: "0212345678" });
  t.after(() => { for (const key of ["SHOONG_API_KEY","SHOONG_SENDER_KEY","SHOONG_CALLBACK_NUMBER"]) {
    if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
  } });
  const fetchMock = t.mock.method(globalThis, "fetch", async () => { throw new Error("timeout"); });
  assert.equal((await sendShoongCustomMessage("01000000000", template.code, "lms", {}, { retry: false })).unknown, true);
  assert.equal(fetchMock.mock.callCount(), 1);
  fetchMock.mock.restore();
  const { message, bindings } = prepareDepositMessage(order, "강의", template);
  assert.ok(message);
  const sent = t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    assert.equal(payload.phone, message.phone);
    assert.equal(payload["channelConfig.templateCode"], template.code);
    assert.equal(payload.callbackNumber, "0212345678");
    assert.equal(template.body.replace(/#\{([^}]+)\}/gu, (_, key) => payload["variables." + key]), message.body);
    return Response.json({ data: { messageId: "mock-id" } });
  });
  const result = await sendShoongCustomMessage(message.phone, template.code, "lms", bindings, { retry: false });
  assert.equal(result.messageId, "mock-id");
  assert.equal(sent.mock.callCount(), 1);
});

test("발송 예약은 상태·계좌 변경을 감지하고, 실패만 재시도하며 주문 재가져오기 후에도 이력을 보존한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table workspaces(id uuid primary key); create table courses(id uuid primary key,workspace_id uuid,name text);
      create table workspace_members(workspace_id uuid,user_id uuid);
      create table course_orders(id uuid primary key,course_id uuid,status text,phone text,member_name text);`);
    await db.exec(readFileSync("supabase/migrations/20261201030504_course_deposit_reminders.sql","utf8"));
    await db.exec(`alter table course_orders add column updated_at timestamptz default now();
      create table message_templates(id text primary key, workspace_id uuid, is_system boolean, template_code text, send_type text, variable_names jsonb);
      create table message_template_previews(workspace_id uuid,template_id text,body text);`);
    await db.exec(readFileSync("supabase/migrations/20261201043442_deposit_template_registry.sql","utf8"));
    const [workspace, course, actor] = Array.from({ length: 3 }, () => randomUUID());
    await db.query("insert into workspaces values ($1)", [workspace]);
    await db.query("insert into courses values ($1,$2,'강의')", [course,workspace]);
    await db.query("insert into workspace_members values ($1,$2)", [workspace,actor]);
    await db.query("insert into course_orders values ($1,$2,$3,$4,$5,$6,$7,$8)", [order.id,course,order.status,order.phone,order.memberName,deposit.bank,deposit.account,deposit.deadline]);
    await db.query("insert into message_templates values ($1,$2,false,$1,'lms',$3)", [template.code,workspace,JSON.stringify(template.variableNames)]);
    await db.query("insert into message_template_previews values ($1,$2,$3)", [workspace,template.code,template.body]);
    const revision = (await db.query<{stamp: string}>("select updated_at::text as stamp from course_orders")).rows[0].stamp;
    const prepared = prepareDepositMessage(order,"강의",template);
    const snapshot = { revision, variableNames: template.variableNames, ...deposit, status: order.status, name: order.memberName, phone: order.phone, course:"강의", template:template.body };
    const reserve = (source = snapshot) => db.query<{ id:string | null }>("select reserve_registered_deposit_message($1,$2,$3,$4,$5) as id",
      [course,order.id,actor,JSON.stringify(source),JSON.stringify({ ...prepared.message, fingerprint:"same" })]);
    await assert.rejects(reserve({ ...snapshot, account:"other" }));
    await assert.rejects(reserve({ ...snapshot, template: "이전 본문" }));
    assert.ok((await reserve()).rows[0].id);
    assert.equal((await reserve()).rows[0].id, null);
    await db.exec("update deposit_message_history set status='failed'");
    assert.ok((await reserve()).rows[0].id);
    await db.exec("update course_orders set status='결제완료'");
    await assert.rejects(reserve());
    await db.exec("delete from course_orders");
    assert.equal((await db.query("select * from deposit_message_history")).rows.length,2);
  } finally { await db.close(); }
});
