import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadSalesMarketingMetrics } from "./sales-marketing";

test("매출 보고서는 저장된 웨비나 결과와 당일 실측, 실제 광고 집행 기록을 구분한다", async () => {
  const courses = [
    { id: "saved", free_webinar_at: "2026-12-10T16:00:00Z" },
    { id: "measured", free_webinar_at: "2026-12-10T16:00:00Z" },
    { id: "empty", free_webinar_at: null },
    { id: "past", free_webinar_at: "2026-12-08T16:00:00Z" },
  ];
  const queries: URL[] = [];
  const client = createClient("https://example.supabase.co", "fixture", {
    global: { fetch: async input => {
      const url = new URL(String(input));
      queries.push(url);
      assert.equal(url.searchParams.get("workspace_id"), "eq.workspace");
      if (url.pathname.endsWith("/courses")) {
        assert.equal(url.searchParams.get("recordings.webinar_day"), "in.(2026-12-11,2026-12-09)");
        return Response.json([
          { id: "saved", webinar: { group_chat_count: 0, live_peak_count: 0 }, recordings: [{ webinar_day: "2026-12-11", peak_viewers: 15 }] },
          { id: "measured", webinar: null, recordings: [{ webinar_day: "2026-12-09", peak_viewers: 98 }, { webinar_day: "2026-12-11", peak_viewers: 64 }] },
          { id: "empty", webinar: null, recordings: [] },
          { id: "past", webinar: null, recordings: [{ webinar_day: "2026-12-11", peak_viewers: 23 }] },
        ]);
      }
      assert.equal(url.searchParams.get("service_scope"), "eq.bizup");
      if (url.pathname.endsWith("/ad_performance_dashboard_summaries")) {
        return Response.json([
          { course_id: "saved", metric_count: 0, spend: 0, ad_leads: 0, paid_landing_leads: 0 },
          { course_id: "measured", metric_count: 4, spend: 1234000, ad_leads: 790, paid_landing_leads: 650 },
          { course_id: "past", metric_count: 1, spend: 0, ad_leads: 0, paid_landing_leads: 0 },
        ]);
      }
      assert.ok(url.pathname.endsWith("/ad_performance_dashboards"));
      assert.equal(url.searchParams.get("latest.order"), "metric_date.desc");
      assert.equal(url.searchParams.get("latest.limit"), "1");
      assert.equal(url.searchParams.get("latest.chat_room_members"), "not.is.null");
      return Response.json([
        { course_id: "saved", latest: [{ chat_room_members: 90 }] },
        { course_id: "measured", latest: [{ chat_room_members: 122 }] },
        { course_id: "past", latest: [] },
      ]);
    } },
  });
  const result = await loadSalesMarketingMetrics(client, "workspace", courses);
  assert.equal(queries.length, 3);
  assert.deepEqual(result.get("saved"), { liveAttendees: 0, adSpend: null, adLeads: null, landingLeads: null, chatMembers: 0 });
  assert.deepEqual(result.get("measured"), { liveAttendees: 64, adSpend: 1234000, adLeads: 790, landingLeads: 650, chatMembers: 122 });
  assert.deepEqual(result.get("empty"), { liveAttendees: null, adSpend: null, adLeads: null, landingLeads: null, chatMembers: null });
  assert.deepEqual(result.get("past"), { liveAttendees: null, adSpend: 0, adLeads: 0, landingLeads: 0, chatMembers: null });
});
