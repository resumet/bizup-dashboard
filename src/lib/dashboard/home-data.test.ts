import assert from "node:assert/strict";
import test from "node:test";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadHomeDashboard } from "./home-data";

test("홈의 검색·강의·WBS는 강의 조회를 공유하고 다른 카드의 응답을 기다리지 않는다", async (t) => {
  const oldUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://home-dashboard.test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "home-dashboard-test-key";
  t.after(() => {
    if (oldUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
  });

  let finishTrips!: () => void;
  const trip = new Promise<void>((resolve) => { finishTrips = resolve; });
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname.endsWith("/business_trip_reports")) {
      await trip;
      return Response.json([{ final_cost: 12000 }]);
    }
    if (url.pathname.endsWith("/courses") && url.searchParams.has("status")) {
      const webinars = ["2026-11-29T15:00:00Z", "2026-11-29T14:59:59Z", "2026-11-28T14:59:59Z"];
      return Response.json(["ongoing", "encore", "completed"].map((status, index) => ({
        id: status, name: status, instructor_name: "강사", cohort: null, free_webinar_at: webinars[index], status,
      })));
    }
    if (url.pathname.endsWith("/course_wbs")) {
      return Response.json([{ course_id: "ongoing", items: [{ id: "i", title: "유료 결제 페이지 제작", completed: true }] }]);
    }
    if (url.pathname.endsWith("/personnel_access")) return Response.json(false);
    return Response.json([]);
  });

  const data = loadHomeDashboard({ workspaceId: "workspace", user: { id: "member" }, isAdmin: false, supabase: createAdminClient() }, "2026-11-30");
  try {
    const [courses, wbs, search, leaves] = await Promise.all([data.courses, data.wbs, data.search, data.leaves]);
    assert.deepEqual(courses?.map((course) => course.id), ["ongoing", "encore"]);
    assert.deepEqual(search.courses.map((course) => course.id), ["ongoing", "encore", "completed"]);
    assert.deepEqual(wbs?.statuses.map((course) => [course.courseId, course.completion.paidDetail]), [["ongoing", true], ["encore", false]]);
    assert.equal(leaves, null);
    assert.deepEqual((await data.webinarBriefs)?.map(course => [course.id, course.timing]), [["ongoing", "오늘"], ["encore", "어제"]]);
    const courseReads = calls.filter((url) => url.pathname.endsWith("/courses") && url.searchParams.get("status") === "in.(ongoing,encore,preparing,completed)");
    assert.equal(courseReads.length, 1);
    const wbsRead = calls.find((url) => url.pathname.endsWith("/course_wbs"));
    assert.equal(wbsRead?.searchParams.get("workspace_id"), "eq.workspace");
    assert.equal(wbsRead?.searchParams.get("courses.status"), "in.(ongoing,encore)");
    assert.ok(!calls.some((url) => /course_wbs_(?:people|templates|employee_names)|course_operations_list_wbs_progress/.test(url.pathname)));
  } finally {
    finishTrips();
    await Promise.all(Object.values(data));
  }
  assert.deepEqual(await data.businessTrips, { unpaidCount: 1, unpaidCost: 12000 });
});
