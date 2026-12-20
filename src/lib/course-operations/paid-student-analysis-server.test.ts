import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadPaidStudentAnalysis } from "./paid-student-analysis-server";
import { loadFreeStudentAnalysis } from "./free-student-analysis-server";
import { COURSE_STATUSES } from "./course-status";

test("워크스페이스 멤버만 모든 상태의 강의를 조회하고 무료 신청만 한 강의도 연결한다", async t => {
  const endpoint = "https://analysis.example";
  for (const [key, value] of Object.entries({ NEXT_PUBLIC_SUPABASE_URL: endpoint, SUPABASE_SERVICE_ROLE_KEY: "fixture" })) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const courses = ["one", "two", "three", "four", "five"].map((id, i) => ({
    id, name: id, cohort: "1", instructor_name: "강사", free_webinar_at: null, status: i ? "completed" : "ongoing",
  }));
  const client = createClient(endpoint, "fixture", { global: { fetch: async input => {
    const request = new URL(input.toString());
    if (request.pathname.endsWith("/workspace_members")) {
      return Response.json(request.searchParams.get("user_id") === "eq.member" ? [{ workspace_id: "ws" }] : []);
    }
    assert.equal(request.searchParams.get("workspace_id"), "eq.ws");
    assert.equal(request.searchParams.get("status"), `in.(${COURSE_STATUSES.join(",")})`);
    return Response.json(courses);
  } } });
  const reads: string[] = [];
  let rosterReads = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new URL(input.toString());
    if (request.pathname.endsWith("/paid_roster_snapshot")) {
      const args = JSON.parse(String(init?.body));
      assert.equal(args.p_actor_id, "member");
      reads.push(args.p_course_id);
      const enrollments = args.p_course_id === "one" ? [{
        id: "enrollment", normalized_phone: "01012345678", normalized_values: { customerName: "수강생", paymentAmount: 10_000 },
        original_values: { memo: "private-memo" },
      }] : [];
      return Response.json({ enrollments, orders: [] });
    }
    assert.equal(request.searchParams.get("workspace_id"), "eq.ws");
    rosterReads++;
    const ids = request.searchParams.get("id")!.slice(4, -1).split(",");
    assert(ids.length <= 4);
    return Response.json(ids.map(id => ({ id, free: id === "five" ? { rows: [
      { phone: "010-1234-5678", email: null }, { phone: "01099998888", email: null },
    ] } : null })));
  });
  assert.equal(await loadPaidStudentAnalysis(client, "outsider"), null);
  assert.equal(await loadFreeStudentAnalysis(client, "outsider"), null);
  assert.equal(rosterReads, 0);
  const free = await loadFreeStudentAnalysis(client, "member");
  assert.equal(rosterReads, 2);
  assert.equal(free?.studentCount, 2);
  assert.deepEqual(free?.ranking.map(student => student.courses), [["five"], ["five"]]);
  assert.equal(reads.length, 0);
  const data = await loadPaidStudentAnalysis(client, "member");
  assert.deepEqual(reads.sort(), courses.map(course => course.id).sort());
  assert.equal(data?.students.length, 1);
  assert.deepEqual(data?.students[0].applied, ["five"]);
  assert.deepEqual(data?.students[0].paid, [{ courseId: "one", amount: 10_000 }]);
  assert.doesNotMatch(JSON.stringify(data), /private-memo|01099998888/u);
});
