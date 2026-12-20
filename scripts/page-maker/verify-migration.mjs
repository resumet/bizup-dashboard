import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}'::jsonb);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.workspaces(id uuid primary key);
    create table public.workspace_members(workspace_id uuid not null, user_id uuid not null, role text not null);
    create function public.personnel_directory(p_workspace_id uuid) returns jsonb language sql stable as $$
      select coalesce(jsonb_agg(jsonb_build_object('user_id', member.user_id, 'name', users.raw_user_meta_data->>'directory_name', 'active', true)), '[]'::jsonb)
      from public.workspace_members member join auth.users users on users.id = member.user_id
      where member.workspace_id = p_workspace_id
    $$;
    grant select on public.workspace_members to authenticated;
    create publication supabase_realtime;
  `);
  const migration = await readFile("supabase/migrations/20261220080222_page_maker_editor.sql", "utf8");
  await db.exec(migration);
  const userA = "11111111-1111-4111-8111-111111111111";
  const userB = "22222222-2222-4222-8222-222222222222";
  const userC = "33333333-3333-4333-8333-333333333333";
  const userD = "44444444-4444-4444-8444-444444444444";
  const workspaceA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const workspaceB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await db.exec(`
    insert into auth.users(id, email, raw_user_meta_data) values
      ('${userA}', 'a@example.test', '{"display_name":"사용자 A","directory_name":"직원 A"}'),
      ('${userB}', 'b@example.test', '{"display_name":"사용자 B","directory_name":"직원 B"}'),
      ('${userC}', 'c@example.test', '{"display_name":"사용자 C","directory_name":"직원 C"}'),
      ('${userD}', 'd@example.test', '{"display_name":"사용자 D","directory_name":"직원 D"}');
    insert into public.workspaces values ('${workspaceA}'), ('${workspaceB}');
    insert into public.workspace_members values ('${workspaceA}', '${userA}', 'admin'), ('${workspaceA}', '${userC}', 'user'), ('${workspaceA}', '${userD}', 'user'), ('${workspaceB}', '${userB}', 'admin');
    insert into page_maker.pages values ('page-a', '${workspaceA}', 'A', 'page', 'r1', 1, '${userA}', '${userA}', 1);
    insert into page_maker.pages values ('page-c', '${workspaceA}', 'C', 'page', 'r1', 1, '${userC}', '${userC}', 1);
    insert into page_maker.page_parts values ('${workspaceA}', 'page-a', 'r1', 0, 'payload-a');
    insert into page_maker.page_parts values ('${workspaceA}', 'page-c', 'r1', 0, 'payload-c');
    insert into page_maker.leases values
      ('editing/page-a', '${workspaceA}', 'tab-a', now() + interval '2 minutes', '{"by":"${userA}"}'),
      ('editing/page-a', '${workspaceB}', 'tab-b', now() + interval '2 minutes', '{"by":"${userB}"}');
  `);
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${userA}';`);
  const ownPage = await db.query("select id from page_maker.pages where id = 'page-a'");
  const ownPart = await db.query("select text from page_maker.page_parts where page_id = 'page-a'");
  const ownLease = await db.query("select holder from page_maker.leases where path = 'editing/page-a'");
  const isWorkspaceAdmin = await db.query("select page_maker.is_admin($1::uuid) as allowed", [workspaceA]);
  const ownProfile = await db.query("select * from page_maker.member_profiles($1::uuid, array[$2::uuid])", [workspaceA, userA]);
  const acquired = await db.query("select page_maker.acquire_lease('editing/page-a', 'tab-a', 120000, '{}', $1::uuid) as acquired", [workspaceA]);
  if (ownPage.rows.length !== 1 || ownPart.rows[0]?.text !== "payload-a" || ownLease.rows[0]?.holder !== "tab-a" || isWorkspaceAdmin.rows[0]?.allowed !== true || ownProfile.rows[0]?.name !== "직원 A" || acquired.rows[0]?.acquired !== true) throw new Error("Member read, profile lookup, workspace admin authorization, or lease extension failed");
  const adminDelete = await db.query("delete from page_maker.pages where id = 'page-c' returning id");
  if (adminDelete.rows[0]?.id !== "page-c") throw new Error("Workspace admin could not delete another member's shared page");
  let ownerChangeDenied = false;
  try {
    await db.query("update page_maker.pages set created_by = $1 where id = 'page-a'", [userB]);
  } catch {
    ownerChangeDenied = true;
  }
  if (!ownerChangeDenied) throw new Error("Page owner could be changed by a workspace member");
  const competingLease = await db.query("select page_maker.acquire_lease('editing/page-a', 'tab-c', 120000, '{}', $1::uuid) as acquired", [workspaceA]);
  if (competingLease.rows[0]?.acquired !== false) throw new Error("A competing same-workspace editor acquired an active lease");
  await db.exec("reset role;");
  await db.query("update page_maker.leases set expires_at = now() - interval '1 second' where workspace_id = $1::uuid and path = 'editing/page-a'", [workspaceA]);
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${userC}';`);
  const expiredLease = await db.query("select page_maker.acquire_lease('editing/page-a', 'tab-c', 120000, '{}', $1::uuid) as acquired", [workspaceA]);
  if (expiredLease.rows[0]?.acquired !== true) throw new Error("A valid workspace member could not acquire an expired lease");
  await db.exec("reset role;");
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${userC}';`);
  const deniedPageDelete = await db.query("delete from page_maker.pages where id = 'page-a' returning id");
  await db.exec(`
    select public.page_maker_put_part('${workspaceA}', 'page-a', 'r2', 0, 'edited');
    select public.page_maker_save('${workspaceA}', 'page-a', 'Edited', 'r2', 1, 2);
    select public.page_maker_put_part('${workspaceA}', 'new', 'rev', 0, 'created');
    select public.page_maker_save('${workspaceA}', 'new', 'New', 'rev', 1, 3);
  `);
  const changed = await db.query("select * from public.page_maker_pages where id='page-a'");
  if (changed.rows[0]?.edited_by !== userC || changed.rows[0]?.created_by !== userA) throw new Error("Team edit failed");
  const removed = await db.query("delete from public.page_maker_pages where id='new' returning id");
  if (removed.rows.length !== 1) throw new Error("Owner delete failed");
  const deniedOwnerPage = await db.query("select id from page_maker.pages where id = 'page-a'");
  const deniedOwnerParts = await db.query("select text from public.page_maker_page_parts where page_id = 'page-a' and rev='r2'");
  if (deniedPageDelete.rows.length !== 0 || deniedOwnerPage.rows.length !== 1 || deniedOwnerParts.rows.length !== 1) throw new Error("A non-owner deleted or lost data from another member's page");
  await db.exec("reset role;");
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${userB}';`);
  const isolatedPage = await db.query("select id from page_maker.pages");
  const isolatedPart = await db.query("select text from page_maker.page_parts");
  const ownLeaseB = await db.query("select holder from page_maker.leases where path = 'editing/page-a'");
  const isOtherWorkspaceAdmin = await db.query("select page_maker.is_admin($1::uuid) as allowed", [workspaceA]);
  const otherWorkspaceProfile = await db.query("select * from page_maker.member_profiles($1::uuid, array[$2::uuid])", [workspaceA, userA]);
  const deniedLease = await db.query("select page_maker.acquire_lease('editing/page-a', 'tab-b', 120000, '{}', $1::uuid) as acquired", [workspaceA]);
  if (isolatedPage.rows.length !== 0 || isolatedPart.rows.length !== 0 || ownLeaseB.rows[0]?.holder !== "tab-b" || isOtherWorkspaceAdmin.rows[0]?.allowed !== false || otherWorkspaceProfile.rows.length !== 0 || deniedLease.rows[0]?.acquired !== false) throw new Error("Cross-workspace page, chunk, lease, profile, or admin access was not denied");
  console.log("Page-maker migration parsed; page/chunk isolation, owner/admin delete, profile scopes, competing and expired leases passed in PGlite.");
} finally {
  await db.close();
}
