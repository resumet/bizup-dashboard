import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { LiveVideo } from "./model";

test("기존 라이브 영상을 같은 강의에서만 교체하며 중복 저장과 오래된 편집을 구분한다", async () => {
  const db = new PGlite();
  const course = crypto.randomUUID(), workspace = crypto.randomUUID(), oldId = crypto.randomUUID();
  const videos = [{ name: "첫 영상", videoUrl: "https://example.com/live", note: "녹화본" }];
  async function save(expected: string[], rows: typeof videos, targetWorkspace = workspace) {
    const result = await db.query<{ links: LiveVideo[] }>(
      "select public.save_course_live_video_links($1,$2,$3,$4) as links",
      [course, targetWorkspace, expected, JSON.stringify(rows)],
    );
    return result.rows[0].links;
  }
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table courses(id uuid primary key, workspace_id uuid);
      create table course_live_videos(id uuid primary key default gen_random_uuid(), course_id uuid references courses(id),
        sort_order smallint, name text not null, video_url text not null, note text not null);
    `);
    await db.exec(await readFile("supabase/migrations/20261206100950_save_course_live_video_links.sql", "utf8"));
    await db.query("insert into courses values ($1,$2)", [course, workspace]);
    await db.query("insert into course_live_videos values ($1,$2,0,'이전 영상','https://example.com/old','')", [oldId, course]);
    const saved = await save([oldId], videos);
    assert.deepEqual(saved.map(({ name, videoUrl, note }) => ({ name, videoUrl, note })), videos);
    assert.deepEqual(await save([oldId], videos), saved);
    await assert.rejects(save([oldId], []), /video_list_changed/);
    await assert.rejects(save([saved[0].id], [], crypto.randomUUID()), /course_not_found/);
    assert.deepEqual(await save([saved[0].id], []), []);
  } finally { await db.close(); }
});
