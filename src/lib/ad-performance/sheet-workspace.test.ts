import assert from "node:assert/strict";
import test from "node:test";

import type { MeaningTrackingImport } from "@/lib/admin/meaning-tracking";
import {
  buildAdPerformanceMetricSnapshot,
  canonicalGoogleSpreadsheetUrl,
  currentSeoulDate,
  extractGoogleSpreadsheetId,
  filterAdPerformanceSourceRowsBeforeDate,
  newestAdPerformanceRows,
  normalizeAdPerformanceSourceRows,
  resolveAdPerformanceSourceDate,
  updateSheetChatMembers,
} from "./sheet-workspace";

const spreadsheetId = "1tV5C6o_MBrX2UIp26fFJ-rXV2p3sFyorGZx_IVg8_4c";

test("강의별 표시 순서는 연도를 해석해 최신순으로 정렬하고 원본과 날짜 없는 행의 순서를 보존한다", () => {
  const rows = [["합계"], ["1월 1일"], ["12월31일"], ["기타"], ["2027-01-02"], ["12/30"]];
  const snapshot = structuredClone(rows);
  assert.deepEqual(newestAdPerformanceRows(rows, "2026-12-26").map(row => row[0]),
    ["2027-01-02", "1월 1일", "12월31일", "12/30", "합계", "기타"]);
  assert.deepEqual(rows, snapshot);
});

test("100행을 넘어도 최신 날짜부터 첫 페이지에 표시한다", () => {
  const rows = Array.from({ length: 102 }, (_, i) => [new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10)]);
  const ordered = newestAdPerformanceRows(rows, "2026-01-01");
  assert.equal(ordered[0][0], "2026-04-12");
  assert.deepEqual(ordered.slice(100), [["2026-01-02"], ["2026-01-01"]]);
});

test("Google Sheets URL만 허용하고 문서 ID를 추출한다", () => {
  assert.equal(
    extractGoogleSpreadsheetId(
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?gid=730841671#gid=730841671`,
    ),
    spreadsheetId,
  );
  assert.equal(
    canonicalGoogleSpreadsheetUrl(spreadsheetId),
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  );
  assert.throws(
    () => extractGoogleSpreadsheetId("https://example.com/spreadsheets/d/not-google"),
    /docs.google.com/,
  );
});

test("원본 시트는 A:P까지 정규화하고 빈 마지막 행을 제거한다", () => {
  const rows = normalizeAdPerformanceSourceRows([
    Array.from({ length: 16 }, (_, index) => `열${index + 1}`),
    ["9월24일", 100],
    [],
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].length, 16);
  assert.equal(rows[0][15], "열16");
  assert.equal(rows[1][1], "100");
  assert.equal(rows[1][15], "");
});

test("연도 없는 날짜는 대시보드 시작일과 가장 가까운 연도로 결정한다", () => {
  assert.equal(
    resolveAdPerformanceSourceDate("12월31일", "2027-01-02"),
    "2026-12-31",
  );
  assert.equal(
    resolveAdPerformanceSourceDate("2026. 9. 30", "2026-09-01"),
    "2026-09-30",
  );
});

test("서울 기준 오늘 이전 날짜의 Google 시트 행만 유지한다", () => {
  const rows = filterAdPerformanceSourceRowsBeforeDate(
    [
      ["미닝웨비나", "총광고비"],
      ["", ""],
      ["9월29일", "100"],
      ["9월30일", "200"],
      ["10월1일", "300"],
      ["합계", "600"],
    ],
    "2026-09-01",
    "2026-09-30",
  );

  assert.equal(rows.length, 3);
  assert.equal(rows[2][0], "9월29일");
});

test("UTC 날짜가 바뀌기 전에도 서울 날짜를 기준으로 오늘을 계산한다", () => {
  assert.equal(
    currentSeoulDate(new Date("2026-09-29T14:59:59.999Z")),
    "2026-09-29",
  );
  assert.equal(
    currentSeoulDate(new Date("2026-09-29T15:00:00.000Z")),
    "2026-09-30",
  );
});

test("원본·유입 엑셀·수기 입력을 날짜별 DB 지표로 합친다", () => {
  const sourceRows = normalizeAdPerformanceSourceRows([
    ["미닝웨비나", "총광고비", "광고 노출", "", "광고 클릭", "", "", "", "", "", "광고집행비용", "", "광고접수DB", ""],
    ["", "", "구글광고", "메타광고", "구글광고", "메타광고", "", "", "", "", "구글광고", "메타광고", "구글광고", "메타광고"],
    ["9월30일", "₩500,000", "1,000", "2,000", "20", "40", "", "", "", "", "₩100,000", "₩400,000", "5", "10", "7", "11"],
  ]);
  const withoutTracking = buildAdPerformanceMetricSnapshot({
    sourceRows,
    dashboardStartDate: "2026-09-01",
    tracking: null,
    manualInputs: {},
    exclusiveEndDate: "2026-10-01",
  });
  assert.deepEqual(withoutTracking[0], {
    metricDate: "2026-09-30",
    googleImpressions: 1000,
    metaImpressions: 2000,
    googleClicks: 20,
    metaClicks: 40,
    googleAdLeads: 5,
    metaAdLeads: 10,
    googleSpend: 100000,
    metaSpend: 400000,
    googleLandingLeads: 7,
    metaLandingLeads: 11,
    adminCumulativeLeads: 0,
    chatRoomMembers: null,
    organicLeadsByName: {},
  });

  const tracking: MeaningTrackingImport = {
    dailyByDate: {
      "09-30": {
        fullDate: "2026-09-30",
        googleLandingDb: 7,
        metaLandingDb: 11,
        organicByChannel: { 유튜브A: 3, 유튜브B: 4 },
      },
    },
    organicChannels: ["유튜브A", "유튜브B"],
    matchedRowCount: 4,
  };
  const combined = buildAdPerformanceMetricSnapshot({
    sourceRows,
    dashboardStartDate: "2026-09-01",
    tracking,
    manualInputs: {
      "2026-09-30": {
        bizupDbCumulative: 77,
        chatMembersCumulative: 120,
      },
    },
    exclusiveEndDate: "2026-10-01",
  });
  assert.deepEqual(combined[0], {
    ...withoutTracking[0],
    adminCumulativeLeads: 77,
    chatRoomMembers: 120,
    organicLeadsByName: { 유튜브A: 3, 유튜브B: 4 },
  });
});

test("원본 시트 날짜 갱신 시 유입 엑셀과 수기 입력 값은 그대로 합친다", () => {
  const tracking: MeaningTrackingImport = {
    dailyByDate: {
      "10-01": {
        fullDate: "2026-10-01",
        googleLandingDb: 7,
        metaLandingDb: 9,
        organicByChannel: { 유튜브: 4 },
      },
    },
    organicChannels: ["유튜브"],
    matchedRowCount: 3,
  };
  const manualInputs = {
    "2026-10-01": {
      bizupDbCumulative: 88,
      chatMembersCumulative: 130,
    },
  };
  const refreshedSourceRows = normalizeAdPerformanceSourceRows([
    ["미닝웨비나", "총광고비", "광고 노출", "", "광고 클릭", "", "", "", "", "", "광고집행비용", "", "광고접수DB", ""],
    ["", "", "구글광고", "메타광고", "구글광고", "메타광고", "", "", "", "", "구글광고", "메타광고", "구글광고", "메타광고"],
    ["10월1일", "", "1,500", "2,500", "30", "50", "", "", "", "", "150,000", "450,000", "6", "12", "8", "10"],
    ["10월2일", "", "1,700", "2,700", "31", "51", "", "", "", "", "170,000", "470,000", "7", "13", "9", "11"],
  ]);

  const metrics = buildAdPerformanceMetricSnapshot({
    sourceRows: refreshedSourceRows,
    dashboardStartDate: "2026-10-01",
    tracking,
    manualInputs,
    exclusiveEndDate: "2026-10-03",
  });

  assert.equal(metrics.length, 2);
  assert.deepEqual(metrics[0], {
    metricDate: "2026-10-01",
    googleImpressions: 1500,
    metaImpressions: 2500,
    googleClicks: 30,
    metaClicks: 50,
    googleAdLeads: 6,
    metaAdLeads: 12,
    googleSpend: 150000,
    metaSpend: 450000,
    googleLandingLeads: 8,
    metaLandingLeads: 10,
    adminCumulativeLeads: 88,
    chatRoomMembers: 130,
    organicLeadsByName: { 유튜브: 4 },
  });
  assert.equal(metrics[1]?.metricDate, "2026-10-02");
  assert.equal(metrics[1]?.googleLandingLeads, 9);
  assert.equal(metrics[1]?.metaLandingLeads, 11);
  assert.equal(metrics[1]?.adminCumulativeLeads, 0);
});

test("유입 엑셀의 어제 그로스임팩트 매체 건수로 랜딩접수 DB를 갱신한다", () => {
  const sourceRows = normalizeAdPerformanceSourceRows([
    ["미닝웨비나", "총광고비"],
    ["", ""],
    ["10월7일", "", "", "", "", "", "", "", "", "", "", "", "", "", "9", "12"],
  ]);
  const tracking: MeaningTrackingImport = {
    dailyByDate: {
      "10-07": {
        fullDate: "2026-10-07",
        googleLandingDb: 3,
        metaLandingDb: 5,
        landingDbImported: true,
        organicByChannel: {},
      },
    },
    organicChannels: [],
    matchedRowCount: 8,
  };

  const [metric] = buildAdPerformanceMetricSnapshot({
    sourceRows,
    dashboardStartDate: "2026-10-01",
    tracking,
    manualInputs: {},
    exclusiveEndDate: "2026-10-08",
  });

  assert.equal(metric.googleLandingLeads, 3);
  assert.equal(metric.metaLandingLeads, 5);
});

test("날짜 입력에서는 자동 누적 비즈업 DB를 보존하고 톡방누적인원만 변경한다", () => {
  const updated = updateSheetChatMembers(
    {
      "2026-10-07": {
        bizupDbCumulative: 242,
        chatMembersCumulative: 100,
      },
    },
    "2026-10-07",
    120,
  );

  assert.deepEqual(updated["2026-10-07"], {
    bizupDbCumulative: 242,
    chatMembersCumulative: 120,
  });
});
