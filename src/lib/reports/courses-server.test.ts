import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { COURSE_STATUSES } from "@/lib/course-operations/course-status";
import { loadReportCourses } from "./courses-server";

test("보고서는 소속 워크스페이스에서 요청한 상태의 강의만 읽으며 미가입자를 등록하지 않는다", async () => {
  const previous = { primary: process.env.PRIMARY_WORKSPACE_ID, intake: process.env.COURSE_INTAKE_WORKSPACE_ID };
  let membershipExists = false;
  const calls: string[] = [];
  let expectedStatuses: readonly string[] = [];
  const client = createClient("https://fixture.example", "fixture-key", { global: { fetch: async (input, init) => {
    assert.equal(init?.method, "GET");
    const url = new URL(input.toString());
    const table = url.pathname.split("/").at(-1)!;
    calls.push(table);
    if (table === "workspace_members") {
      assert.equal(url.searchParams.get("user_id"), "eq.user");
      if (process.env.PRIMARY_WORKSPACE_ID) assert.equal(url.searchParams.get("workspace_id"), "eq.workspace");
      else assert.equal(url.searchParams.get("workspaces.is_primary"), "eq.true");
      return Response.json(membershipExists ? [{ workspace_id: "workspace" }] : []);
    }
    assert.equal(table, "courses");
    assert.equal(url.searchParams.get("workspace_id"), "eq.workspace");
    assert.equal(url.searchParams.get("status"), `in.(${expectedStatuses.join(",")})`);
    return Response.json([]);
  } } });

  try {
    delete process.env.COURSE_INTAKE_WORKSPACE_ID;
    for (const primary of ["", "workspace"]) {
      process.env.PRIMARY_WORKSPACE_ID = primary;
      membershipExists = false;
      assert.equal(await loadReportCourses(client, "user", COURSE_STATUSES), null);
      assert.deepEqual(calls.splice(0), ["workspace_members"]);
      membershipExists = true;
      for (const statuses of [["completed"] as const, COURSE_STATUSES]) {
        expectedStatuses = statuses;
        assert.deepEqual(await loadReportCourses(client, "user", statuses), []);
        assert.deepEqual(calls.splice(0), ["workspace_members", "courses"]);
      }
    }
  } finally {
    if (previous.primary === undefined) delete process.env.PRIMARY_WORKSPACE_ID;
    else process.env.PRIMARY_WORKSPACE_ID = previous.primary;
    if (previous.intake === undefined) delete process.env.COURSE_INTAKE_WORKSPACE_ID;
    else process.env.COURSE_INTAKE_WORKSPACE_ID = previous.intake;
  }
});
