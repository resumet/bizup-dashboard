import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { guideInput } from "./input";

test("기존 일반 문서와 HTML 소스를 구분하고 입력 모드를 혼합할 수 없다", () => {
  const base = { title: "공지", version: 0 };
  const content = [{ id: crypto.randomUUID(), type: "paragraph", content: "본문" }];
  const html = "\n<style>p {color: red}</style><p>안내</p>\n";
  assert.equal(guideInput.parse({ ...base, content }).mode, "rich");
  assert.deepEqual(guideInput.parse({ ...base, mode: "html", html }), { ...base, mode: "html", html });
  for (const invalid of [{ mode: "html", content, html }, { mode: "rich", html, content }, { html }, { mode: "html", html: " \n" }]) {
    assert.equal(guideInput.safeParse({ ...base, ...invalid }).success, false);
  }
});

test("기존 글의 공개 상태를 보존하고 작성 모드와 최초 작성자를 고정한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table workspaces(id uuid primary key); create schema storage;
      create table storage.buckets(id text,name text,public boolean,allowed_mime_types text[]);`);
    const migrations = "supabase/migrations/";
    await db.exec(await readFile(migrations + "20261205041812_workspace_guide_pages.sql", "utf8"));
    const [space, legacy, guide, author, editor, token] = Array.from({ length: 6 }, () => crypto.randomUUID());
    await db.query("insert into workspaces values ($1)", [space]);
    await db.query("insert into workspace_guide_pages(id,workspace_id,title,content,share_token,share_enabled) values($1,$2,'기존','[{}]',$3,true)", [legacy, space, token]);
    const migration = (await readdir(migrations)).find(file => file.endsWith("_guide_page_authors_and_html.sql"))!;
    await db.exec(await readFile(migrations + migration, "utf8"));
    const publicGuide = () => db.query("select editor_mode,created_by_name,updated_by_name from workspace_guide_pages where share_token=$1 and share_enabled", [token]);
    assert.deepEqual((await publicGuide()).rows, [{ editor_mode: "rich", created_by_name: null, updated_by_name: null }]);
    await db.query(`insert into workspace_guide_pages(id,workspace_id,title,editor_mode,content,html_source,created_by,updated_by,created_by_name,updated_by_name)
      values($1,$2,'신규','html','[]','<h1>제목</h1>',$3,$3,'작성자','작성자')`, [guide, space, author]);
    await db.query("update workspace_guide_pages set html_source='수정',updated_by=$2,updated_by_name='수정자' where id=$1", [guide, editor]);
    assert.deepEqual((await db.query("select created_by,updated_by from workspace_guide_pages where id=$1", [guide])).rows, [{ created_by: author, updated_by: editor }]);
    await assert.rejects(db.query("update workspace_guide_pages set editor_mode='rich',html_source=null,content='[{}]' where id=$1", [guide]));
    await assert.rejects(db.query("update workspace_guide_pages set created_by=$2 where id=$1", [guide, editor]));
    await assert.rejects(db.query("update workspace_guide_pages set content='[{}]' where id=$1", [guide]));
    assert.equal((await db.query<{ allowed: boolean }>("select has_table_privilege('service_role','workspace_guide_pages','DELETE') as allowed")).rows[0].allowed, true);
    await db.query("delete from workspace_guide_pages where id=$1 and share_enabled=false", [legacy]);
    assert.equal((await publicGuide()).rows.length, 1);
    await db.query("delete from workspace_guide_pages where id=$1 and share_enabled=true", [legacy]);
    assert.equal((await publicGuide()).rows.length, 0);
  } finally { await db.close(); }
});
