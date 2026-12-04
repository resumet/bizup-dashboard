import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { parseInformationChange } from "./information";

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
