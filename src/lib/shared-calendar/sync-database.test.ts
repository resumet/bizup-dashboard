import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("캘린더 변경 이력은 커밋된 변경을 워크스페이스별로 구분하고 오래된 커서를 초기화한다", async () => {
  const db = new PGlite();
  const workspace = "00000000-0000-4000-8000-000000000001";
  const other = "00000000-0000-4000-8000-000000000002";
  const id = "00000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema calendar_private; grant usage on schema calendar_private to service_role;
      create schema auth;
      create table public.workspaces(id uuid primary key);
      create table auth.users(id uuid primary key,email text,created_at timestamptz,raw_user_meta_data jsonb,
        email_confirmed_at timestamptz,raw_app_meta_data jsonb,banned_until timestamptz);
      create table public.workspace_members(workspace_id uuid,user_id uuid);
      create function public.personnel_access(uuid,uuid) returns boolean language sql as $$
        select exists(select from public.workspace_members where workspace_id=$1 and user_id=$2)
      $$;
      create function public.personnel_directory(uuid) returns jsonb language sql as $$select '[]'::jsonb$$;
      create table public.shared_calendar_events(id uuid,workspace_id uuid);
      create table public.shared_calendar_meeting_types(id uuid,workspace_id uuid);
      create table public.courses(id uuid,workspace_id uuid,name text,instructor_name text,cohort text,free_webinar_at timestamptz,status text);
      create table public.external_marketing_projects(dashboard_id uuid,workspace_id uuid,course_name text,instructor_name text,cohort text,webinar_date date);
      create table public.hr_leave_requests(id uuid,workspace_id uuid,user_id uuid,leave_date date,unit text,status text);
      insert into workspaces values ('${workspace}'), ('${other}');
    `);
    const migration = (await readdir("supabase/migrations")).find(file => file.endsWith("_shared_calendar_change_feed.sql"));
    assert.ok(migration);
    await db.exec(await readFile(`supabase/migrations/${migration}`, "utf8"));
    const read = async (after = 0, viewer: string | null = null, workspaceId = workspace) => {
      const result = await db.query<{ feed: { revision:number; reset:boolean; changes: {kind:string;id:string|null}[]; leaveKey:string } }>(
        "select public.shared_calendar_changes($1,$2,$3) feed", [workspaceId, after, viewer],
      );
      return result.rows[0].feed;
    };
    await db.exec("set role authenticated");
    await assert.rejects(read(), { code: "42501" });
    await db.exec("reset role; set role service_role");
    assert.deepEqual(await read(), { revision: 0, reset: false, changes: [], leaveKey: "" });
    await db.exec("reset role");
    await db.exec(`insert into shared_calendar_events values ('${id}','${workspace}');
      update shared_calendar_events set id=id; delete from shared_calendar_events;
      insert into external_marketing_projects(dashboard_id,workspace_id) values ('${id}','${workspace}');
      insert into hr_leave_requests(id,workspace_id,status) values ('${id}','${workspace}','pending');`);
    assert.equal((await read()).revision, 4);
    assert.deepEqual((await read()).changes.map(x => x.kind).sort(), ["event", "external"]);
    assert.deepEqual((await read(4)).changes, []);
    assert.equal((await read(0,null,other)).revision, 0);
    await db.exec(`begin; insert into courses(id, workspace_id) values ('${id}','${workspace}'); rollback;`);
    assert.equal((await read()).revision, 4);
    await db.exec("update hr_leave_requests set status='approved'");
    assert.deepEqual((await read(4)).changes, []);
    assert.equal((await read(4,id)).leaveKey, "denied");
    await db.exec(`insert into workspace_members values ('${workspace}','${id}'); insert into auth.users(id) values ('${id}')`);
    const visible = await read(4,id);
    assert.deepEqual(visible.changes, [{ kind:"leave", id:null }]);
    assert.match(visible.leaveKey, /^[a-f0-9]{32}$/);
    await db.exec("update auth.users set raw_user_meta_data = '{\"display_name\":\"changed\"}'");
    assert.notEqual((await read(5,id)).leaveKey, visible.leaveKey);
    await db.exec(`insert into shared_calendar_events select gen_random_uuid(), '${workspace}'::uuid from generate_series(1,640)`);
    assert.equal((await read(4)).reset, true);
    assert.deepEqual((await read(4)).changes, []);
    assert.equal((await read(644)).changes.length, 1);
    assert.ok(Number((await db.query<{n:number}>("select count(*)::int n from calendar_private.sync_changes")).rows[0].n) < 640);
  } finally {
    await db.close();
  }
});
