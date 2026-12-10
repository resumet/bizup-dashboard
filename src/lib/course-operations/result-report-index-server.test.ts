import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadResultReportCourses } from "./result-report-index-server";

test("결과 보고서 조회는 소속이 있는 워크스페이스의 완료 강의만 읽으며 미가입자를 등록하지 않는다", async () => {
  const previous = { primary: process.env.PRIMARY_WORKSPACE_ID, intake: process.env.COURSE_INTAKE_WORKSPACE_ID };
  let membershipExists = false;
  const calls: string[] = [];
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
    assert.equal(url.searchParams.get("status"), "in.(completed)");
    return Response.json([]);
  } } });

  try {
    delete process.env.COURSE_INTAKE_WORKSPACE_ID;
    for (const primary of ["", "workspace"]) {
      process.env.PRIMARY_WORKSPACE_ID = primary;
      membershipExists = false;
      assert.equal(await loadResultReportCourses(client, "user"), null);
      assert.deepEqual(calls.splice(0), ["workspace_members"]);
      membershipExists = true;
      assert.deepEqual(await loadResultReportCourses(client, "user"), []);
      assert.deepEqual(calls.splice(0), ["workspace_members", "courses"]);
    }
  } finally {
    if (previous.primary === undefined) delete process.env.PRIMARY_WORKSPACE_ID;
    else process.env.PRIMARY_WORKSPACE_ID = previous.primary;
    if (previous.intake === undefined) delete process.env.COURSE_INTAKE_WORKSPACE_ID;
    else process.env.COURSE_INTAKE_WORKSPACE_ID = previous.intake;
  }
});
