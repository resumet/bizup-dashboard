import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("강의·날짜별 시작과 측정값은 한 번만 저장되고 해당 워크스페이스에서만 조회된다", async () => {
  const db = new PGlite();
  const course = "00000000-0000-4000-8000-000000000001";
  const other = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
      create table public.courses (id uuid primary key, workspace_id uuid not null);
      create function public.is_workspace_member(id uuid) returns boolean language sql stable
        as $$ select id::text = current_setting('test.workspace', true) $$;
      grant select on public.courses to authenticated;
      insert into public.courses values ('${course}','${course}'), ('${other}','${other}');`);
    await db.exec(await readFile("supabase/migrations/20261203110507_webinar_live_viewer_samples.sql", "utf8"));
    await db.exec("set role service_role");
    const register = (id: string, run: string) => db.query(
      "insert into webinar_viewer_recordings values ($1,'2026-12-03',$2,now()) on conflict (course_id,webinar_day) do nothing", [id, run]);
    await register(course, "first");
    await register(course, "second");
    await register(other, "another");
    await db.exec("reset role");
    await db.exec(await readFile("supabase/migrations/20261203112953_webinar_viewer_live_schedule.sql", "utf8"));
    await db.exec("set role service_role");
    assert.deepEqual((await db.query("select distinct recording_status from webinar_viewer_recordings")).rows, [{ recording_status: "legacy" }]);
    await db.query("update webinar_viewer_recordings set recording_status='ended', live_ended_at=now() where course_id=$1", [course]);
    const record = (id: string, viewers: number) => db.query(
      `insert into webinar_viewer_samples values ($1,'2026-12-03','2026-12-03T19:30:00+09:00',now(),'video',$2,'measured')
        on conflict (course_id,webinar_day,scheduled_at) do nothing`, [id, viewers]);
    await record(course, 0);
    await record(course, 50);
    await record(other, 10);
    await db.exec("reset role");
    await db.exec(await readFile("supabase/migrations/20261203113540_webinar_peak_viewers.sql", "utf8"));
    await db.exec("set role service_role");
    const peak = () => db.query("select peak_viewers::int as count from webinar_viewer_recordings where course_id=$1", [course]);
    assert.deepEqual((await peak()).rows, [{ count: 0 }]);
    const later = (at: string, count: number | null) => db.query(
      `insert into webinar_viewer_samples values ($1,'2026-12-03',$2,$2,'video',$3,$4)`,
      [course, at, count, count === null ? "unavailable" : "measured"]);
    await later("2026-12-03T20:10:00+09:00", 48);
    await later("2026-12-03T20:20:00+09:00", 17);
    await later("2026-12-03T20:30:00+09:00", null);
    await later("2026-12-03T20:00:00+09:00", 48);
    assert.deepEqual((await peak()).rows, [{ count: 48 }]);
    assert.deepEqual((await db.query("select peak_measured_at='2026-12-03T20:00:00+09:00'::timestamptz as earliest from webinar_viewer_recordings where course_id=$1", [course])).rows, [{ earliest: true }]);
    await db.exec(`reset role; set test.workspace = '${course}'; set role authenticated`);
    assert.deepEqual((await db.query("select run_id from webinar_viewer_recordings")).rows, [{ run_id: "first" }]);
    assert.deepEqual((await db.query("select distinct course_id from webinar_viewer_samples")).rows, [{ course_id: course }]);
    await assert.rejects(() => record(course, 7), /permission denied/);
    await assert.rejects(() => db.exec("update webinar_viewer_recordings set recording_status='live'"), /permission denied/);
    await db.exec("reset role");
    await db.exec(await readFile("supabase/migrations/20261207002525_webinar_viewer_scheduled_start.sql", "utf8"));
    await db.exec("set role service_role");
    assert.deepEqual((await db.query("select distinct scheduled_start_at from webinar_viewer_recordings")).rows, [{ scheduled_start_at: null }]);
    const schedule = (time: string) => db.query(
      "insert into webinar_viewer_recordings (course_id, webinar_day, run_id, started_at, scheduled_start_at) values ($1, '2026-12-04', 'new', now(), $2) on conflict do nothing",
      [course, time]);
    await assert.rejects(() => schedule("2026-12-04T23:30:00Z"), /check constraint/);
    await schedule("2026-12-04T10:30:00+09:00");
    await schedule("2026-12-04T19:30:00+09:00");
    assert.deepEqual((await db.query("select scheduled_start_at = '2026-12-04T01:30:00Z' as original from webinar_viewer_recordings where run_id='new'")).rows, [{ original: true }]);
  } finally {
    await db.close();
  }
});
