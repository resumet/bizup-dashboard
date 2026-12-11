import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { listRosterBuilderCourses, loadRosterBuilderApplicants } from "./roster-builder-server";
import { FreeStudentsError } from "./server";
import type { Applicant } from "./model";

const course = { id: "first", workspace_id: "workspace", instructor_name: "테스트 강사" };
function context(handler: (url: URL, init?: RequestInit) => Response, instructor: string | null = course.instructor_name) {
  const admin = createClient("https://fixture.example", "fixture-key", {
    global: { fetch: async (input, init) => handler(new URL(input.toString()), init) },
  });
  return { admin, user: { id: "member" }, course: { ...course, instructor_name: instructor } };
}

test("워크스페이스 강의를 웨비나일로 정렬하고 과거·일정 미정도 강사명이 같으면 처음부터 보여 준다", async () => {
  const offsets: number[] = [];
  const ctx = context(url => {
    const p = url.searchParams;
    assert.equal(p.get("workspace_id"), "eq.workspace");
    assert.equal(p.has("instructor_name"), false);
    assert.equal(p.has("status"), false);
    assert.equal(p.get("select"), "id,name,cohort,instructor_name,free_webinar_at,course_free_students(applicant_count)");
    const start = Number(p.get("offset"));
    offsets.push(start);
    return Response.json(Array.from({ length: start ? 1 : 500 }, (_, i) => ({
      id: String(start + i), name: "강의", cohort: String(start + i + 1),
      free_webinar_at: start ? "2500-01-01" : i ? null : "2000-01-01",
      instructor_name: start ? "다른 강사" : " 테스트 강사 ",
      course_free_students: start ? { applicant_count: 2500 } : null,
    })));
  });
  const courses = await listRosterBuilderCourses(ctx);
  assert.deepEqual(offsets, [0, 500]);
  assert.equal(courses.length, 501);
  assert.deepEqual(courses.slice(0, 2).map(c => [c.id, c.count, c.showInitially]), [["500", 2500, false], ["0", 0, true]]);
  assert.equal(courses.filter(c => c.showInitially).length, 500);
  assert.equal(courses[0].instructorName, "다른 강사");
});

test("다른 강사의 강의도 함께 선택하고 무료명단이 없는 강의의 결제자도 전체 명단에서 제외한다", async () => {
  const payer = { username: "동명이인", phone: "01012345678", email: null, mediaChannel: "채널 A" } as Applicant;
  const other = { ...payer, phone: "01012345679", mediaChannel: "채널 B" };
  const paidRequests: string[] = [];
  const ctx = context((url, init) => {
    if (url.pathname.endsWith("/courses")) {
      const p = url.searchParams;
      assert.equal(p.get("workspace_id"), "eq.workspace");
      assert.equal(p.has("instructor_name"), false);
      assert.equal(p.get("id"), "in.(first,second,third)");
      assert.equal(p.get("select"), "id,name,cohort,free_webinar_at,course_free_students(rows)");
      return Response.json(["first", "second", "third"].map((id, i) => ({
        id, name: "강의", cohort: String(i + 1), free_webinar_at: null,
        course_free_students: id === "second" ? null : { rows: [payer, other] },
      })));
    }
    assert.ok(url.pathname.endsWith("/rpc/paid_roster_snapshot"));
    const body = JSON.parse(String(init?.body));
    assert.equal(body.p_actor_id, "member");
    paidRequests.push(body.p_course_id);
    const phone = body.p_course_id === "second" ? "+82 10 1234 5678" : other.phone;
    return Response.json({ orders: [{ record_key: "receipt", phone, status: "결제완료",
      payment_amount: 120, refund_amount: 0, current_amount: 120, payment_date: null }], enrollments: [] });
  });
  const ids = ["first", "second", "third"];
  const all = await loadRosterBuilderApplicants(ctx, ids, []);
  assert.deepEqual(all.courses.map(c => c.rows), [[payer, other], [], [payer, other]]);
  assert.deepEqual(paidRequests, []);
  const filtered = await loadRosterBuilderApplicants(ctx, ids, ["second", "second"]);
  assert.deepEqual(filtered.courses.map(c => [c.id, c.rows]), [["first", [other]], ["second", []], ["third", [other]]]);
  assert.ok(filtered.excludedPhones.has("01012345678"));
  assert.deepEqual(paidRequests, ["second"]);
  assert.deepEqual((await loadRosterBuilderApplicants(ctx, ids, ["first", "second"])).courses.map(c => c.rows), [[], [], []]);
});

test("현재 강사명이 비어 있으면 현재 강의만 기본 표시하고 미지정 강의끼리 묶지 않는다", async () => {
  const ctx = context(() => Response.json([
    { id: "first", name: "현재", instructor_name: null },
    { id: "second", name: "다른 미지정", instructor_name: " " },
    { id: "third", name: "강사 지정", instructor_name: "다른 강사" },
  ]), null);
  const courses = await listRosterBuilderCourses(ctx);
  assert.deepEqual(courses.map(c => [c.id, c.showInitially]), [["first", true], ["second", false], ["third", false]]);
});

test("다른 워크스페이스의 강의와 잘못된 결제자 제외 요청을 거부한다", async () => {
  const ctx = context(url => {
    assert.ok(url.pathname.endsWith("/courses"));
    assert.equal(url.searchParams.get("workspace_id"), "eq.workspace");
    assert.equal(url.searchParams.get("id"), "in.(first,forged)");
    return Response.json([{ id: "first" }]);
  }, null);
  await assert.rejects(loadRosterBuilderApplicants(ctx, ["first", "forged"], ["forged"]), (e: unknown) => e instanceof FreeStudentsError && e.status === 400);
  await assert.rejects(loadRosterBuilderApplicants(ctx, ["first"], ["other"]), (e: unknown) => e instanceof FreeStudentsError && e.status === 400);
  const failed = context(url => url.pathname.endsWith("/courses")
    ? Response.json([{ id: "first", name: "강의", cohort: "1", free_webinar_at: null, course_free_students: null }])
    : Response.json({ code: "42501", message: "denied" }, { status: 403 }));
  await assert.rejects(loadRosterBuilderApplicants(failed, ["first"], ["first"]), (e: unknown) => e instanceof FreeStudentsError && e.status === 500);
});
