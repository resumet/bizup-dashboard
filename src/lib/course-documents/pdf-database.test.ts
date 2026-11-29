import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("PDF 작업은 비공개이며 중복 claim·만료 lease·실패 재시도가 안전하다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema storage;
      create table public.workspaces(id uuid primary key);
      create table public.courses(id uuid primary key);
      create table public.course_documents(id uuid primary key);
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    `);
    const file = readdirSync("supabase/migrations").find((name) => name.endsWith("_course_document_pdf_imports.sql"))!;
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
    const id = "00000000-0000-4000-8000-000000000001";
    for (const table of ["workspaces", "courses", "course_documents"]) await db.query(`insert into public.${table} values ($1)`, [id]);
    await db.query(`insert into public.course_document_pdf_imports(document_id,course_id,workspace_id,file_name,file_size,sha256,source_path,status) values($1,$1,$1,'a.pdf',10,repeat('a',64),'source.pdf','queued')`, [id]);
    const first = await db.query<{ id: string; lease_token: string }>("select * from public.claim_course_document_pdf_import()");
    assert.equal(first.rows.length, 1);
    assert.equal((await db.query("select * from public.claim_course_document_pdf_import()")).rows.length, 0);
    await db.exec("update public.course_document_pdf_imports set updated_at=now()-interval '11 minutes'");
    const second = await db.query<{ lease_token: string }>("select * from public.claim_course_document_pdf_import()");
    assert.notEqual(first.rows[0].lease_token, second.rows[0].lease_token);
    assert.equal((await db.query("update public.course_document_pdf_imports set status='completed' where lease_token=$1 returning id", [first.rows[0].lease_token])).rows.length, 0);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from public.course_document_pdf_imports"));
    await assert.rejects(db.query("select * from public.claim_course_document_pdf_import()"));
    await db.exec("reset role");
    assert.equal((await db.query<{ public: boolean }>("select public from storage.buckets")).rows[0].public, false);
    assert.equal((await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname='course_document_pdf_imports'")).rows[0].relrowsecurity, true);
    await db.exec("update public.course_document_pdf_imports set attempts=3,updated_at=now()-interval '11 minutes'");
    await db.query("select * from public.claim_course_document_pdf_import()");
    assert.equal((await db.query<{ status: string }>("select status from public.course_document_pdf_imports")).rows[0].status, "failed");
  } finally { await db.close(); }
});

test("공개 문서의 PDF 이미지와 잠금 경계를 발행·수정·삭제와 함께 갱신한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table public.course_documents (
        id uuid primary key, content jsonb not null, status text not null,
        lead_gate_enabled boolean not null, lead_gate_after_block_id text, deleted_at timestamptz
      );
      grant all on public.course_documents to service_role;
    `);
    const documentId = "00000000-0000-4000-8000-000000000001";
    const jobId = "00000000-0000-4000-8000-000000000002";
    const base = `https://documents.example/api/course-document-pdfs/assets/${jobId}`;
    const first = { id: "a", type: "image", url: `${base}/p1-0.png?size=1` };
    const image = (file: string) => ({ type: "image", attrs: { src: `${base}/${file}` } });
    const second = { id: "b", type: "rich_text", content: {
      type: "tableCell", content: [image("p2-0.png"), image("p1-0.png#page"), image("p2-0.png"),
        { type: "text", text: `${base}/p3-0.png` }, image("p4-0.png/more")],
    } };
    const link = { id: "c", type: "link", url: `${base}/p3-0.png` };
    await db.query("insert into public.course_documents values ($1,$2,'published',true,'a',null)", [
      documentId, JSON.stringify([first, second, link]),
    ]);
    const file = readdirSync("supabase/migrations").find((name) => name.endsWith("_course_document_pdf_assets.sql"))!;
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
    const read = async () => (await db.query<{ asset: string; block_ids: string[]; is_public: boolean }>(`
      select asset, block_ids, is_public from public.course_document_pdf_assets
      where document_id = $1 and job_id = $2 order by asset
    `, [documentId, jobId])).rows;
    const visible = { asset: "p1-0.png", block_ids: ["a", "b"], is_public: true };
    const locked = { asset: "p2-0.png", block_ids: ["b"], is_public: false };
    assert.deepEqual(await read(), [visible, locked]);

    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(read());
      await assert.rejects(db.query("select * from public.course_document_pdf_asset_references('[]',false,null)"));
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const edit = (set: string, values: unknown[] = []) =>
      db.query(`update public.course_documents set ${set} where id = $1`, [documentId, ...values]);
    await edit("lead_gate_after_block_id = 'missing'");
    assert.deepEqual(await read(), [visible, { ...locked, is_public: true }]);
    await edit("content = $2, lead_gate_after_block_id = 'c'", [JSON.stringify([link, second])]);
    assert.deepEqual(await read(), [{ ...visible, block_ids: ["b"], is_public: false }, locked]);
    await edit("status = 'draft'");
    assert.deepEqual(await read(), []);
    await edit("status = 'published', lead_gate_enabled = false, lead_gate_after_block_id = null");
    assert.deepEqual(await read(), [{ ...visible, block_ids: ["b"] }, { ...locked, is_public: true }]);
    await edit("deleted_at = now()");
    assert.deepEqual(await read(), []);
    await edit("deleted_at = null, content = $2", [JSON.stringify([first])]);
    assert.deepEqual(await read(), [{ ...visible, block_ids: ["a"] }]);
    await db.query("delete from public.course_documents where id = $1", [documentId]);
    assert.deepEqual(await read(), []);
  } finally { await db.close(); }
});
