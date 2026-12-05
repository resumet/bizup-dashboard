import assert from "node:assert/strict";
import test from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("수동 광고 저장은 확정 시점의 권한·강의 연결·신청 스냅샷을 확인하고 기존 저장 함수로 전달한다", async () => {
  const db = new PGlite();
  const workspace = "00000000-0000-4000-8000-000000000001";
  const dashboard = "00000000-0000-4000-8000-000000000002";
  const course = "00000000-0000-4000-8000-000000000003";
  const actor = "00000000-0000-4000-8000-000000000004";
  const stamp = "2026-11-10T00:00:00Z";
  try {
    await db.exec(`
      create role authenticated; create role anon; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create table public.workspaces(id uuid primary key);
      create table public.ad_performance_dashboards(id uuid primary key, workspace_id uuid, course_id uuid, start_date date, service_scope text);
      create table public.courses(id uuid primary key, workspace_id uuid, status text, landing_page_link text);
      create table public.course_free_students(course_id uuid primary key, source_url text, updated_at timestamptz);
      grant select, update on public.ad_performance_dashboards,public.courses,public.course_free_students to service_role;
      create function public.save_ad_performance_sheet_state(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb) returns integer
      language sql as $$ select $3 + 1 $$;
      insert into auth.users values ('${actor}'); insert into public.workspaces values('${workspace}');
      insert into public.ad_performance_dashboards values('${dashboard}','${workspace}','${course}','2026-11-01','bizup');
      insert into public.courses values('${course}','${workspace}','ongoing','https://example.com');
      insert into public.course_free_students values('${course}','https://example.com','${stamp}');
    `);
    const name = (await readdir("supabase/migrations")).find(value => value.endsWith("_ad_performance_manual_previews.sql"));
    assert.ok(name);
    await db.exec(await readFile("supabase/migrations/" + name, "utf8"));
    await db.exec(await readFile("supabase/migrations/20261205005231_google_landing_page.sql", "utf8"));
    const save = (rosterStamp: string | null, requireOngoing = false, googleUrl = "", baseUrl = "https://example.com") => db.query<{ version: number }>(
      `select public.save_ad_performance_manual_update($1,$2,3,'url','id','sheet','[]',null,'{}','{}','[]',$3,$4,
        '2026-11-01',$8,$5,$6,$7) as version`, [dashboard,actor,workspace,course,rosterStamp,requireOngoing,googleUrl,baseUrl],
    );
    await db.exec("set role authenticated");
    await assert.rejects(save(stamp), /permission denied/);
    await assert.rejects(db.query("select * from public.ad_performance_manual_previews"), /permission denied/);
    await db.exec("set role service_role");
    assert.equal((await save(stamp)).rows[0].version, 4);
    await assert.rejects(save("2026-11-09T00:00:00Z"), /MANUAL_UPDATE_CHANGED/);
    await db.query("update public.courses set status='completed'");
    await assert.rejects(save(stamp, true), /MANUAL_UPDATE_CHANGED/);
    assert.equal((await save(stamp)).rows[0].version, 4);
    await db.query("update public.courses set landing_page_link='changed'");
    await assert.rejects(save(stamp), /MANUAL_UPDATE_CHANGED/);
    await db.query("update public.courses set landing_page_link='https://example.com'");
    await db.query("update public.courses set google_landing_page_link='google'");
    await assert.rejects(save(stamp), /MANUAL_UPDATE_CHANGED/);
    assert.equal((await save(stamp, false, "google")).rows[0].version, 4);
    await db.query("update public.courses set landing_page_link=''");
    assert.equal((await save(null, false, "google", "")).rows[0].version, 4);
    await db.query("update public.courses set landing_page_link='https://example.com', google_landing_page_link=''");
    await db.query("update public.ad_performance_dashboards set course_id=null");
    await assert.rejects(save(stamp), /MANUAL_UPDATE_CHANGED/);
  } finally { await db.close(); }
});
