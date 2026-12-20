import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadCompletedCourseReports } from "./closing-report-server";

test("한 요청에서 완료 강의별 명단 조회를 제한하고 공용 채널 목록을 재사용하며 조회 실패를 강의별로 표시한다", { timeout: 10_000 }, async t => {
  const url = "https://reports.example";
  const keys = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  const previous = keys.map(key => process.env[key]);
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-admin";
  t.after(() => keys.forEach((key, i) => {
    if (previous[i] === undefined) delete process.env[key];
    else process.env[key] = previous[i];
  }));

  const ids = ["course-a", "course-b", "channel-error", "roster-error", "empty", "absent"];
  const courses = ids.map(id => ({ id, name: id, status: "completed", free_webinar_at: null }));
  const session = createClient(url, "fixture-user", { global: { fetch: async input => {
    const request = new URL(input.toString());
    if (request.pathname.endsWith("/workspace_members")) return Response.json([{ workspace_id: "workspace" }]);
    assert.equal(request.searchParams.get("workspace_id"), "eq.workspace");
    assert.equal(request.searchParams.get("status"), "in.(completed)");
    return Response.json(courses);
  } } });

  const requestedRosters: string[] = [];
  const requestedPayments: string[] = [];
  let catalogReads = 0;
  let signalStarted!: () => void;
  const started = new Promise<void>(resolve => { signalStarted = resolve; });
  let allowRosters!: () => void;
  const rosterGate = new Promise<void>(resolve => { allowRosters = resolve; });
  const applicant = { appliedAt: "2026-12-01", phone: "01012340001", email: "", inflowPath: "채널", mediaChannel: "유튜브" };
  const payment = { id: "o", record_key: "o", member_name: "결제자", phone: applicant.phone, email: "payer@example.test",
    status: "결제완료", payment_amount: 10000, refund_amount: 0, current_amount: 10000, payment_date: null };
  const fail = () => Response.json({ message: "fixture failure", code: "22023" }, { status: 400 });
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new URL(input.toString());
    const id = request.searchParams.get("course_id")?.slice(3) ?? "";
    switch (request.pathname.split("/").at(-1)) {
      case "ad_performance_dashboard_summaries":
        assert.equal(request.searchParams.get("workspace_id"), "eq.workspace");
        assert.equal(request.searchParams.get("service_scope"), "eq.bizup");
        return Response.json([{ id: "ads", start_date: "2026-12-01", metric_count: 1, paid_landing_leads: 70, organic_landing_leads: 10 }]);
      case "ad_performance_dashboard_metrics":
        assert.equal(request.searchParams.get("dashboard_id"), "eq.ads");
        return Response.json([{ metric_date: "2026-12-02", google_spend: 100, meta_spend: 200,
          google_ad_leads: 2, meta_ad_leads: 1, google_impressions: 500, meta_impressions: 1000, chat_room_members: 77 }]);
      case "course_webinar_metrics":
        assert(ids.includes(id));
        if (id === "absent") return fail();
        return Response.json([{ group_chat_count: 80, live_start_count: 20, live_peak_count: 50, live_end_count: 0 }]);
      case "course_free_students":
        requestedRosters.push(id);
        if (requestedRosters.length === 3) signalStarted();
        await rosterGate;
        if (id === "roster-error") return fail();
        if (id === "absent") return Response.json([]);
        return Response.json([{ rows: id === "empty" ? [] : id === "channel-error"
          ? [{ ...applicant, inflowPath: "퍼널", mediaChannel: "구글" }, { ...applicant, appliedAt: "2026-12-03", inflowPath: "그로스임팩트", mediaChannel: "메타" }]
          : [applicant] }]);
      case "paid_roster_snapshot": {
        const args = JSON.parse(String(init?.body));
        assert.equal(args.p_actor_id, "actor");
        requestedPayments.push(args.p_course_id);
        return Response.json({ courseName: "", webinarDate: "", jobId: null, version: 0, orders: [payment], enrollments: [] });
      }
      case "youtube_analyzed_channels":
        catalogReads++;
        assert.equal(request.searchParams.get("workspace_id"), "eq.workspace");
        return Response.json([]);
      case "course_youtube_appearances":
        return id === "channel-error" ? fail() : Response.json([]);
      case "internal_youtube_appearances":
      case "course_settlement_projects":
      case "course_costs":
        return Response.json([]);
      default:
        throw new Error(request.pathname);
    }
  });

  const sections = await loadCompletedCourseReports(session, "actor");
  assert.ok(sections);
  await started;
  assert.deepEqual(requestedRosters, ids.slice(0, 3));
  allowRosters();
  assert.deepEqual(sections.map(section => section.course.id), ids);
  const [a, b, failedChannel, failedRoster, empty, absent] = await Promise.all(sections.map(section => section.report));
  assert.equal(catalogReads, 1);
  assert.deepEqual(requestedPayments.sort(), ids.filter(id => id !== "roster-error").sort());
  assert.deepEqual(a?.channels.map(row => [row.applicants, row.payers, row.revenue]), [[1, 1, 10000]]);
  assert.deepEqual(a, b);
  assert.deepEqual(a?.ads, { start: "2026-12-01", rows: [{ metric_date: "2026-12-02", google_spend: 100, meta_spend: 200 }] });
  assert.deepEqual(a?.performance.channels[2], { label: "합계", spend: 300, cpl: 100, cpm: 200 });
  assert.equal(a?.performance.chat, 80);
  assert.equal(a?.outcomes.database, 80);
  assert.deepEqual(a?.adPayers, { 구글: 0, 메타: 0, 합계: 0 });
  assert.equal(a?.performance.end, 0);
  assert.equal(absent?.audienceFailed, true);
  assert.equal(absent?.performance.chat, 77);
  assert.deepEqual(failedChannel?.days, [{ day: "2026-12-01", count: 1 }, { day: "2026-12-03", count: 0 }]);
  assert.equal(failedChannel?.channelLoadFailed, true);
  assert.deepEqual(failedChannel?.adPayers, { 구글: 1, 메타: 0, 합계: 1 });
  assert.equal(failedRoster, null);
  assert.equal(empty?.hasRoster, true);
  assert.equal(absent?.hasRoster, false);
  assert.equal(empty?.applicantCount, 0);
  assert.equal(empty?.totalPayers, 1);
  assert.deepEqual(a?.utms, [{ source: "채널", medium: "유튜브", applicants: 1, payers: 1, revenue: 10000,
    details: [{ name: "결제자", phone: applicant.phone, email: "payer@example.test", amount: 10000 }] }]);
});
