import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { nextPaidSession, parseInformationChange, type PaidSession } from "./information";
import { defaultPaidOptions } from "./pricing";

test("공개 입력은 한 강의에만 저장되며 비활성화·공유 중지와 관리자 동시 수정을 반영한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table courses(id uuid primary key, workspace_id uuid not null, paid_course_gift_folder_link text);`);
    for (const migration of ["20261204054820_course_information", "20261204072657_course_information_sharing"]) {
      await db.exec(await readFile(`supabase/migrations/${migration}.sql`, "utf8"));
    }
    const course = randomUUID(), otherCourse = randomUUID(), workspace = randomUUID();
    await db.query("insert into courses(id,workspace_id) values ($1,$3),($2,$3)", [course, otherCourse, workspace]);
    const share = async (action: string, revision: number, ws = workspace) =>
      (await db.query<{ token: string; enabled: boolean }>("select token,enabled from set_course_information_share($1,$2,$3,$4)",
        [ws, course, action, revision])).rows[0];
    const save = async (token: string, revision: number, section: string, value: unknown = []) =>
      (await db.query<{ revision: number | null }>("select save_shared_course_information($1,$2,$3,$4) as revision",
        [token, revision, section, JSON.stringify(value)])).rows[0].revision;
    assert.equal(await share("open", 0, randomUUID()), undefined);
    const { token } = await share("open", 0);
    assert.equal(await share("open", 0), undefined);
    assert.equal(await save(token, 0, "sessions", [{ number: 1 }]), 1);
    assert.equal(await save(token, 0, "gifts"), null);
    await assert.rejects(save(token, 1, "options"), /Invalid public section/);
    assert.equal(await save(token, 1, "gifts", [{ name: "교재" }]), 2);
    assert.equal(await save(token, 2, "giftFolder", "https://drive.google.com/drive/folders/abcdefgh"), 3);
    assert.deepEqual((await db.query("select course_info_revision,paid_course_gifts from courses where id=$1", [otherCourse])).rows,
      [{ course_info_revision: 0, paid_course_gifts: [] }]);
    assert.deepEqual(await share("close", 1), { token, enabled: false });
    assert.equal(await save(token, 3, "gifts"), -1);
    assert.deepEqual(await share("open", 2), { token, enabled: true });
    const replacement = await share("stop", 3);
    assert.notEqual(replacement.token, token);
    assert.equal(replacement.enabled, false);
    await share("open", 4);
    assert.equal(await save(token, 3, "sessions"), -1);
    assert.equal(await save(replacement.token, 3, "sessions"), 4);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query("select token from course_information_shares"), /permission denied/);
      await assert.rejects(save(replacement.token, 4, "gifts"), /permission denied/);
      await assert.rejects(share("stop", 5), /permission denied/);
      await db.exec("reset role");
    }
  } finally { await db.close(); }
});

test("선물 가치는 기존 빈 금액과 0원을 구별하고 음수와 소수는 거부한다", () => {
  const gift = { id: randomUUID(), name: "교재", format: "PDF" };
  const parse = (fields: Record<string, unknown>) =>
    parseInformationChange({ section: "gifts", revision: 0, rows: [{ ...gift, ...fields }] }).rows[0];
  for (const valueWon of [0, 120000, null]) assert.deepEqual(parse({ valueWon }), { ...gift, valueWon });
  assert.deepEqual(parse({}), { ...gift, valueWon: null });
  for (const valueWon of [-1, 3.5, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => parse({ valueWon }));
});

test("선물은 기존 행을 유지하며 10행으로 초기화하고 옵션 없는 강의만 기본 가격을 적용한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create table courses(id int primary key, paid_course_gifts jsonb not null default '[]', course_info_revision int not null default 0);
      create table course_options(course_id int, sort_order int, name text, list_price int, sale_price int);
      insert into courses(id) values(1),(2);
      insert into course_options values(2,0,'기존반',100,70);`);
    const gift = { id: randomUUID(), name: "교재", format: "기타", valueWon: 15000 };
    await db.query("update courses set paid_course_gifts=$1 where id=2", [JSON.stringify([gift])]);
    await db.exec(await readFile("supabase/migrations/20261204062741_course_gift_values_and_default_options.sql", "utf8"));
    await db.exec("insert into courses(id) values(3)");
    const gifts = (await db.query<{ gifts: { id: string }[] }>("select paid_course_gifts as gifts from courses order by id")).rows;
    assert.deepEqual(gifts.map(row => row.gifts.length), [10,10,10]);
    assert.equal(new Set(gifts.flatMap(row => row.gifts.map(g => g.id))).size, 30);
    assert.deepEqual(gifts[1].gifts[0], gift);
    const prices = await db.query('select name,list_price as "listPrice",sale_price as "salePrice" from course_options where course_id=1 order by sort_order');
    assert.deepEqual(prices.rows, defaultPaidOptions);
    assert.deepEqual((await db.query("select name,sale_price from course_options where course_id=2")).rows, [{ name: "기존반", sale_price: 70 }]);
  } finally { await db.close(); }
});

test("기본 8회차는 한국 개강일부터 매주 생성되며 기존 회차와 삭제된 빈 목록을 보존한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create table courses(
      id integer primary key, starts_at timestamptz not null default '2026-12-27T15:00:00Z',
      paid_course_sessions jsonb not null default '[]', course_info_revision integer not null default 0
    ); insert into courses(id) values(1); insert into courses(id, paid_course_sessions) values(2, '[{"title":"기존"}]');`);
    await db.exec(await readFile("supabase/migrations/20261204061832_default_weekly_course_sessions.sql", "utf8"));
    await db.exec("insert into courses(id) values(3)");
    async function sessions(id: number) {
      return (await db.query<{ paid_course_sessions: PaidSession[] }>("select paid_course_sessions from courses where id=$1", [id])).rows[0].paid_course_sessions;
    }
    for (const id of [1, 3]) {
      const rows = await sessions(id);
      assert.equal(rows.length, 8);
      assert.deepEqual(rows.map(row => row.number), [1,2,3,4,5,6,7,8]);
      assert.ok(rows.every(row => row.time === "20:00" && row.format === "온라인"));
      assert.equal(rows[0].date, "2026-12-28");
      assert.equal(rows[7].date, "2027-02-15");
      assert.doesNotThrow(() => parseInformationChange({ section: "sessions", rows, revision: 0 }));
      assert.equal(nextPaidSession(rows, rows[0].date).date, "2027-02-22");
    }
    assert.deepEqual(await sessions(2), [{ title: "기존" }]);
    await db.exec("update courses set paid_course_sessions='[]' where id=3");
    assert.deepEqual(await sessions(3), []);
    assert.equal(nextPaidSession([], "2026-12-28").time, "20:00");
  } finally { await db.close(); }
});

test("회차를 정렬하고 중복 회차, 잘못된 일정, 지원하지 않는 선물 형태를 거부한다", () => {
  const session = { id: randomUUID(), title: "기본", details: "", number: 2, format: "VOD", date: "2026-12-07", time: "19:30" };
  const parse = (rows: unknown[]) => parseInformationChange({ section: "sessions", revision: 0, rows });
  assert.equal(parse([session, { ...session, number: 1, id: randomUUID() }]).rows[1].id, session.id);
  assert.throws(() => parse([session, { ...session, id: randomUUID() }]), /회차/);
  assert.throws(() => parse([{ ...session, time: "24:05" }]));
  assert.throws(() => parse([{ ...session, date: "2026-02-30" }]));
  assert.throws(() => parseInformationChange({ section: "gifts", revision: 0, rows: [{ id: randomUUID(), name: "선물", format: "온라인" }] }));
});

test("강의별 저장은 기존 옵션 ID를 보존하고 동시 수정 및 다른 강의 옵션 충돌 시 원자적으로 보호한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table courses(id uuid primary key,workspace_id uuid);
      create table course_options(id uuid primary key,course_id uuid references courses(id),name text,list_price bigint,
        sale_price bigint,group_chat_link text,entry_code text,sort_order smallint);
    `);
    const workspace = randomUUID(), course = randomUUID(), other = randomUUID();
    const id = randomUUID(), foreignId = randomUUID();
    await db.query("insert into courses values ($1,$3), ($2,$3)", [course, other, workspace]);
    await db.query("insert into course_options(id,course_id,name) values ($1,$2,'old'),($3,$4,'other')", [id, course, foreignId, other]);
    await db.exec(await readFile("supabase/migrations/20261204054820_course_information.sql", "utf8"));
    const save = async (section: string, rows: unknown[], rev: number, ws = workspace) =>
      (await db.query<{ rev: number | null }>("select save_course_information($1,$2,$3,$4,$5) as rev",
        [ws, course, rev, section, JSON.stringify(rows)])).rows[0].rev;
    const option = { id, name: "새 가격", listPrice: 25000, salePrice: 20000, groupChatLink: "", entryCode: "" };
    const gift = { id: randomUUID(), name: "워크북", format: "PDF" };
    assert.equal(await save("gifts", [gift], 0), 1);
    assert.equal(await save("options", [], 0), null);
    assert.equal(await save("options", [], 1, randomUUID()), null);
    assert.equal(await save("options", [option], 1), 2);
    await assert.rejects(save("options", [{ ...option, id: foreignId }], 2));
    assert.deepEqual((await db.query("select id,name from course_options where course_id=$1", [course])).rows, [{ id, name: "새 가격" }]);
    assert.equal(await save("options", [], 2), 3);
    const result = await db.query<{ paid_course_gifts: unknown }>("select paid_course_gifts from courses where id=$1", [course]);
    assert.deepEqual(result.rows[0].paid_course_gifts, [gift]);
    assert.equal(await save("gifts", [], 3), 4);
  } finally { await db.close(); }
});
