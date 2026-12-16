import assert from "node:assert/strict";
import test from "node:test";
import type { ReconcileOrder, RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { firstPayerMetrics } from "./closing-report-daily";
import { summarizeClosingReport, type ClosingYoutubeContext } from "./closing-report";

test("연결된 광고 시작일이 없는 강의는 첫 결제자와 전체 평균 집계에서 제외한다", () => {
  const channels = new Map([["2026-12-01", new Map([["메타", { applicants: 1, payers: 1, revenue: 10000 }]])]]);
  for (const ads of [null, { start: "", rows: [] }, { start: "2026-02-30", rows: [] }]) {
    assert.equal(firstPayerMetrics(channels, "2026-12-14", ads), null);
  }
  assert.equal(firstPayerMetrics(channels, "2026-12-14", { start: "2026-12-01", rows: [] })?.offset, -13);
});

function order(id: number, phone = `0101234${String(id).padStart(4, "0")}`, email = `user${id}@example.test`): ReconcileOrder {
  return {
    id: String(id), record_key: String(id), member_name: "", phone, email, option_name: "",
    status: "결제완료", payment_amount: 10000, refund_amount: 0, current_amount: 10000, payment_date: null,
  };
}

function snapshot(orders: ReconcileOrder[]): RosterSnapshot {
  return { courseName: "", webinarDate: "", jobId: null, version: 0, orders, enrollments: [] };
}

function application(appliedAt: string, phone = "", email = "", inflowPath = "", mediaChannel = "") {
  return { appliedAt, phone, email, inflowPath, mediaChannel };
}

const youtube: ClosingYoutubeContext = {
  resolveChannel: (source, medium) => medium === "youtube" ? source : null,
  costs: new Map(),
  unmatchedFees: 0,
};

function applicationDays(applicants: ReturnType<typeof application>[], payments: RosterSnapshot) {
  return summarizeClosingReport(applicants, payments, youtube).days;
}

test("광고 시작 전 최초 신청자는 재신청과 결제도 제외하고 한국 시간 시작일 자정부터 포함한다", () => {
  const early = { ...order(1), member_name: "사전 신청" };
  const included = order(2);
  const report = summarizeClosingReport([
    application("2026-09-24T14:59:59Z", early.phone, "", "이전", "youtube"),
    application("2026-09-26", early.phone, "", "재신청", "youtube"),
    application("2026-09-24", "01012347777"),
    application("2026-09-24T15:00:00Z", included.phone, "", "시작일", "youtube"),
  ], snapshot([early, included]), youtube, "2026-09-25");
  assert.deepEqual(report.excluded, { applicants: 2, payers: [{ day: "2026-09-24", name: "사전 신청", amount: 10000 }], revenue: 10000 });
  assert.equal(report.applicantCount, 1);
  assert.equal(report.totalPayers, 1);
  assert.equal(report.totalRevenue, 10000);
  assert.deepEqual(report.undatedPayers, []);
  assert.deepEqual(report.applicationSummary.days, [["2026-09-25", 1]]);
  assert.deepEqual([...report.dailyChannels.keys()], ["2026-09-25"]);
  assert.deepEqual(report.utms.map(row => row.source), ["시작일"]);
  assert.deepEqual(report.channels.map(row => row.name), ["시작일"]);
});

test("신청일 미확인 명단은 중복 결제를 합산하고 연락처 없는 결제자의 이름도 보존한다", () => {
  const missingDate = { ...order(1), member_name: "가" };
  const unmatched = { ...order(2), member_name: "나" };
  const anonymous = { ...order(3, "", ""), member_name: "다" };
  const dated = order(4);
  const report = summarizeClosingReport([application("", missingDate.phone), application("2026-12-05", dated.phone)],
    snapshot([missingDate, { ...missingDate, id: "5", record_key: "5" }, unmatched, anonymous, dated]), null);
  assert.deepEqual(report.undatedPayers, [
    { name: "가", amount: 20000 }, { name: "나", amount: 10000 }, { name: "다", amount: 10000 },
  ]);
});

test("일별 UTM은 서로 다른 날짜의 복수 결제를 최초 무료 신청일에 한 명으로 집계한다", () => {
  const payer = { ...order(1), payment_date: "2026-12-05" };
  const report = summarizeClosingReport([
    application("2026-12-01", payer.phone, "", "그로스임팩트", "메타"),
    application("2026-12-04", payer.phone, "", "그로스임팩트", "구글"),
    application("2026-12-03", "01098765432", "", "유튜브", "구글"),
  ], snapshot([payer, { ...payer, id: "2", record_key: "2", payment_date: "2026-12-14" }, { ...order(3), payment_date: null }]), null);
  assert.deepEqual(report.dailyChannels.get("2026-12-01")?.get("메타"), { applicants: 1, payers: 1, revenue: 20000 });
  assert.equal(report.dailyChannels.has("2026-12-05"), false);
  assert.equal(report.dailyChannels.has("2026-12-14"), false);
  assert.equal(report.dailyChannels.get("2026-12-03")?.get("유튜브 · 구글")?.applicants, 1);
  assert.equal(report.dailyChannels.get("")?.get("UTM 미확인")?.revenue, 10000);
});

test("그래프 상세는 최초 신청일과 UTM에 결제자를 한 번 표시하고 복수 결제액을 합산한다", () => {
  const payer = { ...order(1), member_name: "홍길동" };
  const report = summarizeClosingReport([
    application("2026-12-05", payer.phone, "", "그로스임팩트", "구글"),
    application("2026-12-04", payer.phone, "", "오가닉", "릴스트리"),
    application("2026-12-04", "01022223333"),
  ], snapshot([payer, { ...payer, id: "2", record_key: "2" }]), null);
  assert.deepEqual(report.payersByDay, {
    "2026-12-04": [{ name: "홍길동", phone: payer.phone, amount: 20000, utm: "오가닉-릴스트리" }],
  });
});

test("모든 한국 시간 신청일을 결제자 실인원순으로, 동률이면 이른 날짜부터 표시한다", () => {
  const payers = Array.from({ length: 6 }, (_, index) => order(index + 1));
  const payments = snapshot([...payers, { ...payers[0], id: "repeat", record_key: "repeat" }]);
  const applicants = [
    application("2026-12-08", payers[0].phone),
    application("2026-12-03T15:10:00Z", "+82 10-1234-0001"),
    application("2026-12-07", "", " USER1@EXAMPLE.TEST "),
    application("2026-12-04 00:01:00", payers[1].phone),
    application("2026-12-01", payers[2].phone),
    application("2026-12-01", payers[3].phone),
    application("2026-12-05", payers[4].phone),
    application("2026-12-06", payers[5].phone),
    application("날짜 미상", payers[5].phone),
    application("2026-12-01", "01011112222"),
  ];
  assert.deepEqual(applicationDays(applicants, payments), [
    { day: "2026-12-01", count: 2 }, { day: "2026-12-04", count: 2 }, { day: "2026-12-05", count: 1 },
    { day: "2026-12-06", count: 1 }, { day: "2026-12-07", count: 0 }, { day: "2026-12-08", count: 0 },
  ]);
});

test("전화번호가 다른 두 결제자의 공용 이메일은 단독 매칭에 쓰지 않고 이메일로만 확인된 결제자는 한 번 집계한다", () => {
  const one = order(1), two = order(2);
  const payments = snapshot([one, { ...two, email: one.email }, order(3, "", "solo@example.test")]);
  assert.deepEqual(applicationDays([
    application("2026-12-01", "", one.email),
    application("2026-12-02", one.phone, one.email),
    application("2026-12-02", two.phone, one.email),
    application("2026-12-03", "", "solo@example.test"),
    application("2026-12-04", "01011112222", " SOLO@example.test "),
  ], payments), [
    { day: "2026-12-02", count: 2 }, { day: "2026-12-03", count: 1 },
    { day: "2026-12-01", count: 0 }, { day: "2026-12-04", count: 0 },
  ]);
});

test("신청일 미상은 제외하고 결제자가 없는 신청일은 0명으로 반환한다", () => {
  const payer = order(1);
  assert.deepEqual(applicationDays([application("", payer.phone), application("2026-12-03")], snapshot([payer])), [
    { day: "2026-12-03", count: 0 },
  ]);
  assert.deepEqual(applicationDays([application("", payer.phone)], snapshot([payer])), []);
});

test("같은 주문에서 확인한 여러 연락처와 반복 결제 기록은 한 결제자의 최초 신청일로 합친다", () => {
  const payments = snapshot([
    order(1, "01011110001 / 01011110002", "new@example.test"),
    order(2, "01011110002", "old@example.test"),
    order(3, "", "old@example.test / alias@example.test"),
  ]);
  assert.deepEqual(applicationDays([
    application("2026-12-03", "01011110001"),
    application("2026-12-02", "01011110002"),
    application("2026-12-01", "", "alias@example.test"),
    application("2026-12-04", "", "new@example.test"),
  ], payments), [
    { day: "2026-12-01", count: 1 }, { day: "2026-12-02", count: 0 },
    { day: "2026-12-03", count: 0 }, { day: "2026-12-04", count: 0 },
  ]);
});

test("최초 유입 채널에서 한 명의 복수 주문과 부분 환불을 합산하고 출연료 및 RS 대비 매출을 계산한다", () => {
  const first = order(1), second = order(2);
  const payments = snapshot([
    first,
    { ...first, id: "repayment", record_key: "repayment", status: "부분환불", refund_amount: 2000, current_amount: 0 },
    second,
  ]);
  const applicants = [
    application("2026-12-09", first.phone, "", "B", "youtube"),
    application("2026-12-04", first.phone, "", "A", "youtube"),
    application("2026-12-05", "", first.email, "A", "youtube"),
    application("2026-12-02", second.phone, "", "ad", "meta"),
    application("2026-12-04", second.phone, "", "B", "youtube"),
    application("2026-12-05", "01055551234", "", "A", "youtube"),
    application("2026-12-06", "01055551234", "", "B", "youtube"),
    application("2026-12-06", "01055550000", "", "B", "youtube"),
  ];
  const report = summarizeClosingReport(applicants, payments, { ...youtube, costs: new Map([
    ["A", { appearanceFee: 5000, rsFee: 1000 }],
    ["C", { appearanceFee: 2000, rsFee: 0 }],
  ]) });
  assert.deepEqual(report.channels, [
    { name: "A", applicants: 2, payers: 1, conversionPercent: 50, revenue: 18000, appearanceFee: 5000, rsFee: 1000, spend: 6000, revenueToSpendPercent: 300 },
    { name: "B", applicants: 1, payers: 0, conversionPercent: 0, revenue: 0, appearanceFee: null, rsFee: null, spend: null, revenueToSpendPercent: null },
    { name: "C", applicants: 0, payers: 0, conversionPercent: null, revenue: 0, appearanceFee: 2000, rsFee: 0, spend: 2000, revenueToSpendPercent: 0 },
  ]);
});

test("나중에 이메일로 결제자가 확인되면 같은 무료 신청 전화번호의 최초 채널로 귀속한다", () => {
  const payer = order(1, "", "payer@example.test");
  const applicants = [
    application("2026-12-03", "01099999999", payer.email, "B", "youtube"),
    application("2026-12-01", "01099999999", "", "A", "youtube"),
    application("2026-12-04", "", payer.email, "B", "youtube"),
  ];
  const { channels, days } = summarizeClosingReport(applicants, snapshot([payer]), youtube);
  assert.deepEqual(channels.map(row => [row.name, row.applicants, row.payers, row.revenue]), [["A", 1, 1, 10000]]);
  assert.deepEqual(days[0], { day: "2026-12-01", count: 1 });
});

test("0원 비용과 채널이 확인되지 않은 비용은 매출 비율을 부풀리지 않는다", () => {
  const payer = order(1);
  const applicants = [application("", payer.phone, "", "A", "youtube")];
  for (const [appearanceFee, unmatchedFees] of [[0, 0], [500, 100]]) {
    const result = summarizeClosingReport(applicants, snapshot([payer]), {
      ...youtube, costs: new Map([["A", { appearanceFee, rsFee: 0 }]]), unmatchedFees,
    });
    assert.equal(result.channels[0].revenueToSpendPercent, null);
    assert.equal(result.channels[0].revenue, 10000);
    assert.equal(result.unmatchedFees, unmatchedFees);
    assert.deepEqual(result.days, []);
  }
});
