import assert from "node:assert/strict";
import test from "node:test";
import { parseCreativeWorkbook } from "./source";
import { filterCreativeRowsByNickname, summarizeCreativeRows } from "./model";

test("최신 API 원본의 초코라떼 성과를 닉네임과 3기 기간으로 조회한다", () => {
  const rows = parseCreativeWorkbook([
    { sheet: "campaignList_raw", data: [["webinarName", "condition"], ["초코라떼웨비나", "chocolatte"]] },
    { sheet: "gads_api_raw", data: [
      ["level", "date", "campaign_name", "campaign_id", "ad_group_id", "ad_group_name", "ad_id", "ad_name", "ad_status", "cost", "impressions", "clicks", "conv__강의 신청 (applyCourse)", "fetched_at"],
      ["ad", "2026-12-17", "2701_chocolatte_webinar", "1", "2", "그룹", "3", "소재", "ENABLED", 42923, 4166, 35, 1, "2026-12-18T01:00:00Z"],
      ["campaign", "2026-12-17", "2701_chocolatte_webinar", "1", "", "", "", "", "", 42923, 4166, 35, 1, "2026-12-18T01:00:00Z"],
    ] },
  ]);
  const filtered = filterCreativeRowsByNickname(rows, "초코라떼", { startDate: "2026-12-17", endDate: "2026-12-17" });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].group, "그룹");
  assert.equal(filtered[0].status, "ENABLED");
  assert.deepEqual(summarizeCreativeRows(filtered), { cost: 42923, impressions: 4166, clicks: 35, conversions: 1 });
});
