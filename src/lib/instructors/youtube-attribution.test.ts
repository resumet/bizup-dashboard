import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadClosingYoutubeContext } from "@/lib/course-operations/closing-report-channels";
import { courseSettlementCosts } from "./performance-data";
import { courseYoutubeAttribution, type Expense } from "./youtube-attribution";

test("오가닉 유튜브 코드와 매체명은 같은 채널로 집계하며 제휴 코드를 혼동하지 않는다", () => {
  const { resolveChannel } = courseYoutubeAttribution([], [], [], new Map());
  assert.equal(resolveChannel("오가닉", "OO8PAj"), "오늘의사장님");
  assert.equal(resolveChannel("오가닉", "유튜브-오늘의사장님"), "오늘의사장님");
  assert.equal(resolveChannel("organic", "xwFZU2"), "퇴근후부업");
  assert.equal(resolveChannel("제휴", "xwFZU2"), null);
  assert.equal(resolveChannel("오가닉", "유튜브"), "채널 미확인");
});

test("지급한 출연료는 부가세를 포함하고 RS는 선택한 결제자의 저장 금액만 반영한다", () => {
  const expense: Expense = { name: "유튜브 비용", categoryCode: "YOUTUBE_FIXED", managerName: "", grossAmount: 9999 };
  const appearance = { appearanceId: "1", channelName: "TV봄", channelUrl: "", linkedChannelId: null, linkedChannelName: "",
    linkedChannelUrl: "", appearanceFee: 10005, included: true };
  const payer = { orderId: "1", name: "신청자", rsLabel: "", paymentAmount: 500, feeAmount: 50, included: true };
  const rs = { appearanceId: "1", channelName: "tv 봄", channelUrl: "", rsPercent: 10, payers: [payer, { ...payer, orderId: "2", included: false }] };
  const context = courseYoutubeAttribution(["TV봄", "자체 채널", "채널C"], [], [
    { ...expense, calculationDetails: { kind: "YOUTUBE_APPEARANCE_FEE", version: 1, calculatedAt: "", channels: [
      appearance, { ...appearance, channelName: "무료", appearanceFee: 0 },
      { ...appearance, channelName: "제외", included: false },
    ] } },
    { ...expense, calculationDetails: { kind: "YOUTUBE_RS", version: 1, calculatedAt: "", channels: [
      rs, { ...rs, channelName: "무료", rsPercent: 0, payers: [] },
      { ...rs, channelName: "채널C", rsPercent: null, payers: [{ ...payer, feeAmount: 0 }] },
    ] } },
    { ...expense, categoryCode: "LEGACY", name: "유튜브 출연 RS비용（TV 봄）", grossAmount: 17 },
    { ...expense, categoryCode: "GOOGLE_AD", name: "유튜브 출연료 광고" },
    { ...expense, name: "유튜브 출연료", grossAmount: 100 },
  ], new Map());
  assert.deepEqual(Object.fromEntries(context.costs), {
    TV봄: { appearanceFee: 11006, rsFee: 67 }, "자체 채널": { appearanceFee: null, rsFee: null },
    채널C: { appearanceFee: null, rsFee: null }, 무료: { appearanceFee: 0, rsFee: 0 },
  });
  assert.equal(context.unmatchedFees, 100);
});

test("강의 실제 출연과 자체 채널, 고유 별칭, 선택한 UTM을 연결하고 동일 비용은 확정본에서 한 번만 읽는다", async () => {
  const calls: string[] = [];
  const client = createClient("https://fixture.example", "fixture-key", { global: { fetch: async (input, init) => {
    assert.equal(init?.method, "GET");
    const url = new URL(input.toString());
    const table = url.pathname.split("/").pop()!;
    const query = url.searchParams;
    calls.push(table);
    if (["course_youtube_appearances", "internal_youtube_appearances", "course_settlement_projects", "course_landing_utms"].includes(table))
      assert.equal(query.get("course_id"), "eq.course");
    if (["internal_youtube_appearances", "course_settlement_projects", "youtube_analyzed_channels"].includes(table))
      assert.equal(query.get("workspace_id"), "eq.workspace");
    switch (table) {
      case "course_settlement_projects": return Response.json([{ id: "settlement", statement_draft: {} }]);
      case "settlement_cost_snapshots":
        assert.equal(query.get("settlement_id"), "eq.settlement");
        return Response.json([{ cost_snapshot: { name: "유튜브 출연료", categoryCode: "YOUTUBE_FIXED", managerName: "A tv", grossAmount: 110 } }]);
      case "course_youtube_appearances":
        assert.equal(query.get("request_status"), "eq.confirmed");
        return Response.json([{ channel_name: "A TV", landing_utm: "https://fixture.example/selected", video_url: "video" },
          { channel_name: "미출연", filming_date: "2000-01-01", filming_confirmed: false }]);
      case "internal_youtube_appearances":
        assert.match(query.get("select") ?? "", /internal_youtube_channels/);
        return Response.json([{ channel: { name: "자체" }, filming_date: "2020-01-01" }, { channel: { name: "예약" }, filming_date: "2099-01-01" }]);
      case "youtube_analyzed_channels":
        return Response.json([["정식채널", "A TV"], ["첫 번째", "겹침"], ["두 번째", "겹침"]].map(([name, alias]) =>
          ({ channel: { name, url: "https://youtube.com/@" + name }, alias })));
      case "course_landing_utms":
        return Response.json([{ medium: "유튜브", referral_code: "모집 코드", url: "https://fixture.example/selected" }]);
      default: throw new Error(table);
    }
  } } });
  const context = await loadClosingYoutubeContext(client, "workspace", "course", [{ inflowPath: "개별채널", mediaChannel: "유튜브" }]);
  assert.deepEqual(Object.fromEntries(context.costs), { 정식채널: { appearanceFee: 110, rsFee: null }, 자체: { appearanceFee: null, rsFee: null } });
  for (const source of ["모집코드", "A tV", "정식 채널"]) assert.equal(context.resolveChannel(source, "Youtube"), "정식채널");
  assert.equal(context.resolveChannel("유튜브", "모집코드"), "정식채널");
  assert.equal(context.resolveChannel("오가닉", "자체"), "자체");
  assert.equal(context.resolveChannel("개별 채널", ""), "개별채널");
  assert.equal(context.resolveChannel("모집코드", "인스타그램"), null);
  assert.equal(context.resolveChannel("겹침", ""), null);
  assert.equal(context.resolveChannel("겹침", "유튜브"), "채널 미확인");
  assert.equal(context.resolveChannel("미기재", "유튜브"), "채널 미확인");
  assert.equal(context.resolveChannel("현장속으로_자체McN", "유튜브"), "현장속으로");
  assert.equal(context.resolveChannel("현장속으로_자체McN", "A TV"), "정식채널");
  assert.equal(context.resolveChannel("모집코드", "자체"), "자체");
  assert.equal(context.resolveChannel("구글", "A TV"), null);
  assert.equal(context.resolveChannel("Instagram", "자체"), null);
  assert.equal(context.resolveChannel("현장속으로_자체McN", "현장속으로_메타"), null);
  assert.equal(calls.includes("course_costs"), false);
});

test("확정한 구형 정산서에는 당시 비용을 사용하고 작성 중일 때는 지급·정산 포함 비용만 읽는다", async () => {
  for (const confirmedAt of ["2026-01-01", ""]) {
    let readLive = false;
    const client = createClient("https://fixture.example", "fixture-key", { global: { fetch: async input => {
      const url = new URL(input.toString());
      switch (url.pathname.split("/").pop()) {
        case "course_settlement_projects": return Response.json([{ id: "id", statement_draft: {
          confirmedAt, costs: [{ id: "cost", name: "유튜브 출연료(채널)", amount: 97, manager: "담당", burden: "company" }],
        } }]);
        case "settlement_cost_snapshots": return Response.json([]);
        case "course_costs":
          readLive = true;
          assert.equal(url.searchParams.get("status"), "eq.PAID");
          assert.equal(url.searchParams.get("include_in_settlement"), "eq.true");
          assert.equal(url.searchParams.get("deleted_at"), "is.null");
          return Response.json([{ name: "유튜브 출연료(채널)", categoryCode: "YOUTUBE_FIXED", managerName: "담당", grossAmount: 138 }]);
        default: throw new Error(url.pathname);
      }
    } } });
    const costs = await courseSettlementCosts(client, "workspace", "course");
    assert.equal(readLive, !confirmedAt);
    assert.equal(costs.length, 1);
    assert.equal(costs[0].grossAmount, confirmedAt ? 97 : 138);
  }
});
