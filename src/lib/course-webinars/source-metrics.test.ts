import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadWebinarSourceMetrics } from "./server";

test("업데이트는 시작 슬롯과 종료 직전 실측값, 설정 광고비, 최대 도달 시간을 사용한다", async () => {
  const start = "2026-12-07T01:30:00.000Z";
  const end = "2026-12-07T03:00:00.000Z";
  const data: Record<string, unknown> = {
    courses: { free_webinar_at: start },
    ad_performance_dashboards: { id: "dashboard", total_budget: 1200000 },
    ad_performance_dashboard_metrics: { chat_room_members: 200 },
    webinar_viewer_recordings: { scheduled_start_at: start, peak_viewers: 150, peak_measured_at: "2026-12-07T02:45:00Z", live_ended_at: end },
  };
  const client = { from(table: string) {
    const filters: Record<string, unknown> = {};
    const read = () => {
      if (table !== "webinar_viewer_samples") return { data: data[table], error: null };
      assert.equal(filters.status, "measured");
      assert.equal(filters.webinar_day, "2026-12-07");
      if (filters.scheduled_at === start) return { data: { viewers: 0 }, error: null };
      assert.equal(filters.measured_at, end);
      assert.equal(filters.descending, "measured_at");
      return { data: { viewers: 80 }, error: null };
    };
    const q = {
      select: () => q, not: () => q, limit: () => q,
      eq: (key: string, value: unknown) => { filters[key] = value; return q; },
      lte: (key: string, value: unknown) => { filters[key] = value; return q; },
      order: (key: string, options: { ascending: boolean }) => { if (!options.ascending) filters.descending = key; return q; },
      single: read, maybeSingle: read,
    };
    return q;
  } } as unknown as SupabaseClient;
  assert.deepEqual(await loadWebinarSourceMetrics(client, "course"), {
    group_chat_count: 200, ad_spend: 1200000, live_start_count: 0, live_end_count: 80, live_peak_count: 150, hours_to_peak: 1.25,
  });
  data.webinar_viewer_recordings = null;
  data.ad_performance_dashboards = null;
  assert.deepEqual(await loadWebinarSourceMetrics(client, "course"), {});
});
