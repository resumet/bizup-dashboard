import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { changedSession, copySessions, nextPaidSession, parseInformationChange, readClasses, writeClasses, type PaidSession } from "./information";
import { defaultPaidOptions } from "./pricing";
import { minimumSessionDate, moveSession, numberSessions, sortSessionsByDate } from "./information";

test("드래그 순서와 역전된 진행일을 보존하고 요청할 때만 진행일순으로 정렬한다", () => {
  const rows = ["2026-12-31", "2027-01-02", "2027-01-08"].map((date, i) =>
    ({ ...nextPaidSession([], date), number: i + 1, title: String(i), details: "내용" + i }));
  const moved = moveSession(rows, 2, 0);
  assert.deepEqual(moved.map(row => row.number), [1, 2, 3]);
  assert.deepEqual(moved.map(row => row.title), ["2", "0", "1"]);
  const saved = parseInformationChange({ section: "sessions", revision: 0, rows: writeClasses(readClasses(moved)) });
  if (saved.section !== "sessions") assert.fail();
  const loaded = readClasses(saved.rows)[0].sessions;
  assert.deepEqual(loaded, moved);
  assert.deepEqual(sortSessionsByDate(loaded), rows);
  assert.deepEqual(moveSession(moved, 0, 2), rows);
  assert.deepEqual(numberSessions(moved.slice(1)), rows.slice(0, 2));
  assert.equal(minimumSessionDate(), undefined);
  assert.equal(minimumSessionDate(rows[0]), "2027-01-01");
  assert.equal(minimumSessionDate({ ...rows[0], date: "2028-02-28" }), "2028-02-29");
  assert.equal(minimumSessionDate(moved[0]), "2027-01-09");
});

test("기존 회차를 첫 클래스로 읽고 복사본과 빈 클래스를 순서대로 저장한다", () => {
  const first = nextPaidSession([], "2026-12-21");
  const classes = readClasses([first]);
  classes[0].name = "기본반";
  const [copy] = copySessions([first]);
  assert.notEqual(copy.id, first.id);
  assert.equal(changedSession(copy, first), false);
  for (const patch of [{ title: "변경" }, { details: "추가" }, { date: "2026-12-22" }, { time: "13:00" }, { timeUndecided: true }]) {
    assert.equal(changedSession({ ...copy, ...patch }, first), true);
  }
  const added = nextPaidSession([copy], first.date);
  assert.equal(changedSession(added, undefined), true);
  copy.title = "심화";
  assert.equal(first.title, "");
  classes.push({ id: randomUUID(), name: "심화반", sessions: [added, copy] },
    { id: randomUUID(), name: "주말반", sessions: [] });
  const parse = () => parseInformationChange({ section: "sessions", revision: 1, rows: writeClasses(classes) });
  const saved = parse();
  if (saved.section !== "sessions") assert.fail("커리큘럼 저장 실패");
  const loaded = readClasses(saved.rows);
  assert.deepEqual(loaded.map(group => group.name), ["기본반", "심화반", "주말반"]);
  assert.deepEqual(loaded.map(group => group.sessions), [[first], [copy, added], []]);
  classes[1].sessions.push(...copySessions([first]));
  assert.throws(parse, /회차/);
});

test("리셋은 선택한 섹션만 초기화하고 공개 권한과 동시 수정 버전을 확인한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table courses(id uuid primary key, workspace_id uuid, starts_at timestamptz);
      create table course_options(id uuid primary key default gen_random_uuid(),course_id uuid,name text,sort_order int,
        list_price bigint,sale_price bigint,group_chat_link text,entry_code text);`);
    for (const name of ["20261204054820_course_information","20261204061832_default_weekly_course_sessions",
      "20261204062741_course_gift_values_and_default_options","20261204070328_paid_course_gift_folder",
      "20261204072657_course_information_sharing","20261204091012_reset_course_information_section"]) {
      await db.exec(await readFile(`supabase/migrations/${name}.sql`, "utf8"));
    }
    const course = randomUUID(), workspace = randomUUID(), token = randomUUID();
    await db.query(`insert into courses(id,workspace_id,starts_at,paid_course_sessions,paid_course_gifts,paid_course_gift_folder_link)
      values ($1,$2,'2026-12-27T15:00:00Z','[{"title":"기존 회차"}]','[{"name":"교재"}]','folder')`, [course,workspace]);
    await db.query("insert into course_information_shares(course_id,token,enabled) values($1,$2,true)",[course,token]);
    const reset = async (section: string, rev: number, publicToken: string | null = null, ws = workspace) =>
      (await db.query<{ result: { revision?: number; unavailable?: boolean; rows: Record<string,unknown>[] } | null }>(
        "select reset_course_information_section($1,$2,$3,$4,$5,$6) as result",
        [publicToken ? null : course,publicToken ? null : ws,publicToken,rev,section,JSON.stringify(defaultPaidOptions)])).rows[0].result;
    assert.equal((await reset("sessions",0,null,randomUUID()))?.unavailable,true);
    const sessions = (await reset("sessions",0,token))!.rows;
    assert.equal(sessions.length,8);
    assert.deepEqual([sessions[0].date,sessions[7].date],["2026-12-28","2027-02-15"]);
    assert.ok(sessions.every(row => row.time === "20:00" && row.format === "온라인" && row.title === ""));
    assert.deepEqual((await db.query("select paid_course_gifts,paid_course_gift_folder_link from courses")).rows,
      [{paid_course_gifts:[{name:"교재"}],paid_course_gift_folder_link:"folder"}]);
    assert.equal(await reset("gifts",0,token),null);
    await assert.rejects(reset("options",1,token),/Forbidden section/);
    const gifts = (await reset("gifts",1,token))!.rows;
    assert.equal(gifts.length,10);
    assert.ok(gifts.every(g => g.name === "" && g.valueWon === null && g.format === "PDF"));
    await db.query("insert into course_options(course_id,name,group_chat_link) values ($1,'삭제할 옵션','기존 주소')",[course]);
    assert.deepEqual((await reset("options",2))!.rows.map(row => [row.name,row.listPrice,row.salePrice,row.groupChatLink,row.entryCode]),
      defaultPaidOptions.map(o => [o.name,o.listPrice,o.salePrice,"",""]));
    assert.equal((await db.query("select id from course_options")).rows.length,2);
    assert.deepEqual((await db.query("select paid_course_sessions,paid_course_gifts,paid_course_gift_folder_link from courses")).rows,
      [{paid_course_sessions:sessions,paid_course_gifts:gifts,paid_course_gift_folder_link:""}]);
    await db.exec("update course_information_shares set enabled=false");
    assert.equal((await reset("sessions",3,token))?.unavailable,true);
  } finally { await db.close(); }
});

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
  const license = { id: randomUUID(), name: "3개월 사용권", format: "프로그램 이용권", valueWon: 99000 };
  assert.deepEqual(parseInformationChange({ section: "gifts", revision: 0, rows: [license] }).rows, [license]);
  const session = { id: randomUUID(), title: "기본", details: "", number: 2, format: "VOD", date: "2026-12-07", time: "19:30" };
  const parse = (rows: unknown[]) => parseInformationChange({ section: "sessions", revision: 0, rows });
  assert.equal(parse([session, { ...session, number: 1, id: randomUUID() }]).rows[1].id, session.id);
  assert.throws(() => parse([session, { ...session, id: randomUUID() }]), /회차/);
  assert.throws(() => parse([{ ...session, time: "24:05" }]));
  assert.throws(() => parse([{ ...session, date: "2026-02-30" }]));
  assert.throws(() => parseInformationChange({ section: "gifts", revision: 0, rows: [{ id: randomUUID(), name: "선물", format: "온라인" }] }));
});

test("컨설팅 회차는 24시간 시작시간과 미정 상태를 함께 저장한다", () => {
  for (const format of ["1:1컨설팅", "그룹컨설팅"]) {
    const row = { ...nextPaidSession([], "2026-12-28"), format, time: "09:05", timeUndecided: true };
    const parse = (changes: object) => parseInformationChange({ section: "sessions", revision: 0, rows: [{ ...row, ...changes }] });
    assert.deepEqual(parse({}).rows, [row]);
    assert.deepEqual(parse({ timeUndecided: false }).rows, [{ ...row, timeUndecided: false }]);
    assert.throws(() => parse({ time: "29:00" }));
  }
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
