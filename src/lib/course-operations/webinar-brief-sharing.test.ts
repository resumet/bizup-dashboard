import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("통합 진행정보 공개는 강의별로 권한과 버전을 확인하고 중지한 주소를 폐기한다", async () => {
  const db = new PGlite();
  const course = randomUUID(), workspace = randomUUID();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create table courses(id uuid primary key, workspace_id uuid);");
    const migration = (await readdir("supabase/migrations")).find(name => name.endsWith("_webinar_brief_sharing.sql"));
    assert.ok(migration);
    await db.exec(await readFile(`supabase/migrations/${migration}`, "utf8"));
    await db.query("insert into courses values ($1,$2)", [course, workspace]);
    const change = async (action: string, revision: number, workspaceId = workspace) =>
      (await db.query<{ token: string; enabled: boolean }>(
        "select * from set_webinar_brief_share($1,$2,$3,$4)", [workspaceId, course, action, revision],
      )).rows;
    assert.deepEqual(await change("open", 0, randomUUID()), []);
    const [opened] = await change("open", 0);
    assert.equal(opened.enabled, true);
    assert.deepEqual(await change("close", 0), []);
    const [closed] = await change("close", 1);
    assert.equal(closed.enabled, false);
    assert.equal(closed.token, opened.token);
    const [stopped] = await change("stop", 2);
    assert.notEqual(stopped.token, opened.token);
    assert.equal((await change("open", 3))[0].token, stopped.token);
    await db.exec("set role anon");
    await assert.rejects(db.query("select token from webinar_brief_shares"), /permission denied/);
    await assert.rejects(change("open", 4), /permission denied/);
  } finally { await db.close(); }
});
