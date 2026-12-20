import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const courseId = "00000000-0000-4000-8000-000000000003";
const dashboardId = "00000000-0000-4000-8000-000000000004";
const blogChannelId = "00000000-0000-4000-8000-000000000005";
const youtubeChannelId = "00000000-0000-4000-8000-000000000006";
const unassignedDashboardId = "00000000-0000-4000-8000-000000000007";
const secondUnassignedDashboardId = "00000000-0000-4000-8000-000000000008";

test("강의마다 하나의 광고성과 대시보드와 날짜별 지표를 저장한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table public.workspaces(id uuid primary key);
      create table public.workspace_members(workspace_id uuid, user_id uuid);
      create table public.courses(
        id uuid primary key,
        workspace_id uuid not null references public.workspaces(id) on delete cascade,
        name text not null,
        instructor_name text not null,
        starts_at timestamptz not null
      );
      create function public.is_workspace_member(target_workspace uuid)
      returns boolean language sql stable as
        $$ select exists(select 1 from public.workspace_members where workspace_id = target_workspace) $$;
      insert into auth.users values ('${userId}');
      insert into public.workspaces values ('${workspaceId}');
      insert into public.workspace_members values ('${workspaceId}', '${userId}');
      insert into public.courses values ('${courseId}', '${workspaceId}', '마케팅 강의', '김강사', '2026-10-01T00:00:00Z');
    `);
    await db.exec(await readFile("supabase/migrations_archive/20260929/202609230004_ad_performance_dashboard.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations_archive/20260929/202609230005_course_ad_performance_dashboards.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations_archive/20260929/202609230006_ad_chat_room_members.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations/202609300001_ad_performance_sheet_workspace.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations/20261001144602_allow_unassigned_ad_performance_dashboards.sql", "utf8"));

    await db.query(
      `insert into public.ad_performance_dashboards
        (id,workspace_id,course_id,start_date,total_budget,created_by,updated_by)
       values ($1,$2,null,'2026-10-01',30000000,$3,$3),
              ($4,$2,null,'2026-10-01',30000000,$3,$3)`,
      [unassignedDashboardId, workspaceId, userId, secondUnassignedDashboardId],
    );
    assert.equal(
      Number(
        (
          await db.query<{ count: string }>(
            "select count(*) from public.ad_performance_dashboards where course_id is null",
          )
        ).rows[0].count,
      ),
      2,
    );
    await db.query(
      "delete from public.ad_performance_dashboards where course_id is null",
    );

    await db.query(
      `insert into public.ad_performance_dashboards
        (id,workspace_id,course_id,start_date,total_budget,created_by,updated_by)
       values ($1,$2,$3,'2026-09-01',1000000,$4,$4)`,
      [dashboardId, workspaceId, courseId, userId],
    );
    await db.exec(await readFile("supabase/migrations/20261115025552_add_ad_performance_applicant_list_url.sql", "utf8"));
    assert.equal((await db.query<{ applicant_list_url: string }>(
      "select applicant_list_url from public.ad_performance_dashboards where id = $1", [dashboardId],
    )).rows[0].applicant_list_url, "");
    const applicantUrl = "https://admin.systemnova.co.kr/free-courses/88b413ed-0ee1-4fd5-872d-b7ede9cb1f53/";
    await db.query("update public.ad_performance_dashboards set applicant_list_url = $1 where id = $2", [applicantUrl, dashboardId]);
    assert.equal((await db.query<{ applicant_list_url: string }>(
      "select applicant_list_url from public.ad_performance_dashboards where id = $1", [dashboardId],
    )).rows[0].applicant_list_url, applicantUrl);
    await db.query(
      `insert into public.ad_performance_dashboard_metrics
        (dashboard_id,metric_date,google_impressions,meta_impressions,google_clicks,meta_clicks,
         google_ad_leads,meta_ad_leads,google_spend,meta_spend,google_landing_leads,
         meta_landing_leads,admin_cumulative_leads,created_by,updated_by)
       values ($1,'2026-09-01',8000,2000,200,100,20,10,300000,200000,18,7,28,$2,$2)`,
      [dashboardId, userId],
    );
    await db.query(
      `insert into public.ad_performance_organic_channels(id,dashboard_id,name,sort_order,created_by)
       values ($1,$2,'블로그',0,$3),($4,$2,'유튜브',1,$3)`,
      [blogChannelId, dashboardId, userId, youtubeChannelId],
    );
    await db.query(
      `insert into public.ad_performance_organic_metric_values
        (dashboard_id,channel_id,metric_date,lead_count,created_by,updated_by)
       values ($1,$2,'2026-09-01',5,$4,$4),($1,$3,'2026-09-01',3,$4,$4)`,
      [dashboardId, blogChannelId, youtubeChannelId, userId],
    );

    assert.equal((await db.query<{ chat_room_members: number | null }>("select chat_room_members from public.ad_performance_dashboard_metrics where dashboard_id=$1", [dashboardId])).rows[0].chat_room_members, null);
    await db.query("update public.ad_performance_dashboard_metrics set chat_room_members=125 where dashboard_id=$1", [dashboardId]);
    assert.equal(Number((await db.query<{ chat_room_members: number }>("select chat_room_members from public.ad_performance_dashboard_metrics where dashboard_id=$1", [dashboardId])).rows[0].chat_room_members), 125);
    await assert.rejects(db.query("update public.ad_performance_dashboard_metrics set chat_room_members=-1 where dashboard_id=$1", [dashboardId]), /check constraint/);

    const result = await db.query<{
      impressions: string;
      clicks: string;
      leads: string;
      spend: string;
      paid_landing_leads: string;
      admin_cumulative_leads: string;
    }>(`
      select
        sum(google_impressions + meta_impressions) impressions,
        sum(google_clicks + meta_clicks) clicks,
        sum(google_ad_leads + meta_ad_leads) leads,
        sum(google_spend + meta_spend) spend,
        sum(google_landing_leads + meta_landing_leads) paid_landing_leads,
        max(admin_cumulative_leads) admin_cumulative_leads
      from public.ad_performance_dashboard_metrics
      where dashboard_id = '${dashboardId}'
    `);
    assert.deepEqual(Object.fromEntries(Object.entries(result.rows[0]).map(([key, value]) => [key, Number(value)])), {
      impressions: 10_000,
      clicks: 300,
      leads: 30,
      spend: 500_000,
      paid_landing_leads: 25,
      admin_cumulative_leads: 28,
    });
    const summary = await db.query<{ metric_count: string; spend: string; ad_leads: string; paid_landing_leads: string; organic_landing_leads: string; admin_cumulative_leads: string }>(
      "select metric_count,spend,ad_leads,paid_landing_leads,organic_landing_leads,admin_cumulative_leads from public.ad_performance_dashboard_summaries where id = $1",
      [dashboardId],
    );
    assert.deepEqual(Object.fromEntries(Object.entries(summary.rows[0]).map(([key, value]) => [key, Number(value)])), {
      metric_count: 1,
      spend: 500_000,
      ad_leads: 30,
      paid_landing_leads: 25,
      organic_landing_leads: 8,
      admin_cumulative_leads: 28,
    });

    const savedVersion = await db.query<{ save_ad_performance_sheet_state: number }>(
      `select public.save_ad_performance_sheet_state(
        $1, $2, 0,
        'https://docs.google.com/spreadsheets/d/1234567890abcdef/edit',
        '1234567890abcdef',
        '첫번째 시트',
        '[["날짜"],["헤더"],["9월1일"]]'::jsonb,
        'tracking.xlsx',
        '{"dailyByDate":{},"organicChannels":["새채널"],"matchedRowCount":1}'::jsonb,
        '{"2026-09-01":{"bizupDbCumulative":40,"chatMembersCumulative":150}}'::jsonb,
        '[{"metricDate":"2026-09-01","googleImpressions":9000,"metaImpressions":3000,"googleClicks":210,"metaClicks":110,"googleAdLeads":21,"metaAdLeads":11,"googleSpend":310000,"metaSpend":210000,"googleLandingLeads":19,"metaLandingLeads":8,"adminCumulativeLeads":40,"chatRoomMembers":150,"organicLeadsByName":{"새채널":4}}]'::jsonb
      )`,
      [dashboardId, userId],
    );
    assert.equal(Number(savedVersion.rows[0].save_ad_performance_sheet_state), 1);
    const state = await db.query<{ version: number; sheet_name: string }>(
      "select version,sheet_name from public.ad_performance_sheet_states where dashboard_id=$1",
      [dashboardId],
    );
    assert.deepEqual(state.rows[0], { version: 1, sheet_name: "첫번째 시트" });
    const managedMetric = await db.query<{
      google_impressions: string;
      google_landing_leads: string;
      admin_cumulative_leads: string;
      chat_room_members: string;
      managed_by_sheet: boolean;
    }>(
      "select google_impressions,google_landing_leads,admin_cumulative_leads,chat_room_members,managed_by_sheet from public.ad_performance_dashboard_metrics where dashboard_id=$1 and metric_date='2026-09-01'",
      [dashboardId],
    );
    assert.deepEqual(
      {
        ...managedMetric.rows[0],
        google_impressions: Number(managedMetric.rows[0].google_impressions),
        google_landing_leads: Number(managedMetric.rows[0].google_landing_leads),
        admin_cumulative_leads: Number(managedMetric.rows[0].admin_cumulative_leads),
        chat_room_members: Number(managedMetric.rows[0].chat_room_members),
      },
      {
        google_impressions: 9000,
        google_landing_leads: 19,
        admin_cumulative_leads: 40,
        chat_room_members: 150,
        managed_by_sheet: true,
      },
    );
    assert.equal(
      Number(
        (
          await db.query<{ lead_count: string }>(
            `select value.lead_count
             from public.ad_performance_organic_metric_values value
             join public.ad_performance_organic_channels channel on channel.id=value.channel_id
             where value.dashboard_id=$1 and channel.name='새채널'`,
            [dashboardId],
          )
        ).rows[0].lead_count,
      ),
      4,
    );
    await assert.rejects(
      db.query(
        `select public.save_ad_performance_sheet_state(
          $1,$2,0,'https://docs.google.com/spreadsheets/d/1234567890abcdef/edit',
          '1234567890abcdef','첫번째 시트','[]'::jsonb,null,null,'{}'::jsonb,'[]'::jsonb
        )`,
        [dashboardId, userId],
      ),
      /다른 사용자가 시트 데이터를 변경했습니다/,
    );

    await assert.rejects(
      db.query(
        `insert into public.ad_performance_dashboards
          (workspace_id,course_id,start_date,total_budget,created_by,updated_by)
         values ($1,$2,'2026-09-02',0,$3,$3)`,
        [workspaceId, courseId, userId],
      ),
      /ad_performance_dashboards_workspace_id_course_id_key/,
    );
    await assert.rejects(
      db.query(
        `insert into public.ad_performance_dashboard_metrics
          (dashboard_id,metric_date,google_spend,created_by,updated_by)
         values ($1,'2026-09-02',-1,$2,$2)`,
        [dashboardId, userId],
      ),
      /google_spend_check/,
    );

    await db.exec(`alter table public.courses add column status text default 'ongoing', add column landing_page_link text;
      alter table public.ad_performance_dashboards add column service_scope text default 'bizup';`);
    await db.exec(await readFile("supabase/migrations/20261212012736_ad_performance_end_date.sql", "utf8"));
    const readEndDate = () => db.query("select end_date::text from public.ad_performance_dashboard_summaries where id=$1", [dashboardId]);
    assert.deepEqual((await readEndDate()).rows, [{ end_date: null }]);
    await db.query("update public.ad_performance_dashboards set end_date='2026-12-14' where id=$1", [dashboardId]);
    assert.deepEqual((await readEndDate()).rows, [{ end_date: "2026-12-14" }]);
    await assert.rejects(db.query("update public.ad_performance_dashboards set end_date=start_date-1 where id=$1", [dashboardId]));
    await db.exec(await readFile("supabase/migrations/20261115174241_add_course_free_students.sql", "utf8"));
    const guardMigration = (await readdir("supabase/migrations")).find(name => name.endsWith("_ad_performance_manual_previews.sql"));
    assert.ok(guardMigration);
    await db.exec(await readFile(`supabase/migrations/${guardMigration}`, "utf8"));
    const rosterVersion = "2026-11-29T17:00:00.000Z";
    await db.query("update public.courses set landing_page_link=$1 where id=$2", [applicantUrl, courseId]);
    await db.query("insert into public.course_free_students(course_id,source_url,updated_at) values ($1,$2,$3)", [courseId, applicantUrl, rosterVersion]);
    const saveManual = (roster: string, ongoing: boolean) => db.query<{ version: number }>(
      `select public.save_ad_performance_manual_update($1,$2,1,
        'https://docs.google.com/spreadsheets/d/1234567890abcdef/edit','1234567890abcdef','첫번째 시트',
        '[]',null,null,'{}','[]',$3,$4,'2026-09-01',$5,$6,$7) as version`,
      [dashboardId, userId, workspaceId, courseId, applicantUrl, roster, ongoing],
    );
    await assert.rejects(saveManual("2026-11-28T00:00:00Z", true), /MANUAL_UPDATE_CHANGED/);
    await db.query("update public.courses set status='completed' where id=$1", [courseId]);
    await assert.rejects(saveManual(rosterVersion, true), /MANUAL_UPDATE_CHANGED/);
    assert.equal((await saveManual(rosterVersion, false)).rows[0].version, 2);
    await assert.rejects(saveManual(rosterVersion, false), /다른 사용자가 시트 데이터를 변경했습니다/);

    await db.exec(await readFile("supabase/migrations/20261205005231_google_landing_page.sql", "utf8"));
    const atomicMigration = (await readdir("supabase/migrations")).find(name => name.endsWith("_ad_performance_with_applicants.sql"));
    assert.ok(atomicMigration);
    await db.exec(await readFile(`supabase/migrations/${atomicMigration}`, "utf8"));
    const saveBoth = (version: number, stamp: string | null) => db.query<{ version: number }>(
      `select public.save_ad_performance_with_applicants($1,$2,$3,
        'https://docs.google.com/spreadsheets/d/1234567890abcdef/edit','1234567890abcdef','첫번째 시트',
        '[]',null,null,'{}','[]',$4,$5,'2026-09-01',$6,$7,false,'','[{"username":"신청자"}]') as version`,
      [dashboardId, userId, version, workspaceId, courseId, applicantUrl, stamp],
    );
    await db.exec("set role authenticated");
    await assert.rejects(saveBoth(2, rosterVersion), /permission denied/);
    await db.exec("reset role");
    await assert.rejects(saveBoth(1, rosterVersion), /다른 사용자가 시트 데이터를 변경했습니다/);
    assert.deepEqual((await db.query("select rows from public.course_free_students")).rows, [{ rows: [] }]);
    await assert.rejects(saveBoth(2, null), /MANUAL_UPDATE_CHANGED/);
    assert.equal((await saveBoth(2, rosterVersion)).rows[0].version, 3);
    assert.deepEqual((await db.query("select rows from public.course_free_students")).rows, [{ rows: [{ username: "신청자" }] }]);
    await assert.rejects(saveBoth(3, rosterVersion), /MANUAL_UPDATE_CHANGED/);
    await db.query("delete from public.course_free_students");
    assert.equal((await saveBoth(3, null)).rows[0].version, 4);

    await db.query("delete from public.ad_performance_dashboards where id = $1", [dashboardId]);
    assert.equal((await db.query("select * from public.ad_performance_dashboard_metrics")).rows.length, 0);
    assert.equal((await db.query("select * from public.ad_performance_organic_channels")).rows.length, 0);
    assert.equal((await db.query("select * from public.ad_performance_organic_metric_values")).rows.length, 0);
    assert.equal((await db.query("select * from public.ad_performance_sheet_states")).rows.length, 0);
  } finally {
    await db.close();
  }
});
