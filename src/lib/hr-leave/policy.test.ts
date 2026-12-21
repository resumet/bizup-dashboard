import assert from "node:assert/strict";
import test from "node:test";

import { allocateSelection, currentAllowance, monthlyLeave, annualLeaveDays, isRetroactive, leaveBalance, supportEarnedDays, validLeaveDate } from "./policy";

test("소급신청은 과거 날짜만 별도 동의가 필요하고 한국 신청일을 기준으로 표시한다", () => {
  const today = "2026-12-21";
  assert.equal(validLeaveDate("2026-12-20", today, false), false);
  assert.equal(validLeaveDate("2026-12-20", today, true), true);
  assert.equal(validLeaveDate("2026-02-30", today, true), false);
  assert.equal(validLeaveDate(today, today, false), true);
  assert.equal(isRetroactive({ leave_date: today, created_at: "2026-12-21T14:59:59Z" }), false);
  assert.equal(isRetroactive({ leave_date: today, created_at: "2026-12-21T15:00:00Z" }), true);
});

test("다음 달 전체와 두 달 뒤 같은 날까지 허용하고 소급은 8개월로 제한한다", () => {
  for (let month = 1; month <= 12; month++) {
    const today = `2026-${String(month).padStart(2, "0")}-01`;
    const nextEnd = new Date(Date.UTC(2026, month + 1, 0)).toISOString().slice(0, 10);
    assert.equal(validLeaveDate(nextEnd, today, false), true);
  }
  assert.equal(validLeaveDate("2027-02-28", "2026-12-31", false), true);
  assert.equal(validLeaveDate("2027-03-01", "2026-12-31", true), false);
  assert.equal(validLeaveDate("2027-02-22", "2026-12-21", true), false);
  assert.equal(validLeaveDate("2026-04-21", "2026-12-21", true), true);
  assert.equal(validLeaveDate("2026-04-20", "2026-12-21", true), false);
  assert.equal(validLeaveDate("2024-02-29", "2024-10-31", true), true);
  assert.equal(validLeaveDate("2025-05-01", "2026-01-01", true), true);
});

test("입사월을 포함해 연말까지 월 1개의 기본 휴가를 부여한다", () => {
  assert.equal(annualLeaveDays("2026-01-31", 2026), 12);
  assert.equal(annualLeaveDays("2026-09-21", 2026), 4);
  assert.equal(annualLeaveDays("2026-12-31", 2026), 1);
  assert.equal(annualLeaveDays("2025-12-31", 2026), 12);
  assert.equal(annualLeaveDays("2027-01-01", 2026), 0);
});

test("지원근무 종류와 시간에 따라 추가휴가를 별도로 계산한다", () => {
  assert.equal(supportEarnedDays("night_webinar", "half"), 0.5);
  assert.equal(supportEarnedDays("weekend_holiday", "half"), 0.5);
  assert.equal(supportEarnedDays("weekend_holiday", "full"), 1);
});

test("기본·추가 휴가와 승인·대기 사용량을 분리해 잔여량을 계산한다", () => {
  const balance = leaveBalance(
    12,
    [
      { days: 1, status: "approved" },
      { days: 0.5, status: "pending" },
      { days: 1, status: "rejected" },
    ],
    [
      { earned_days: 0.5, status: "approved" },
      { earned_days: 1, status: "pending" },
    ],
  );
  assert.deepEqual(balance, {
    baseGranted: 12,
    extraGranted: 0.5,
    used: 1,
    pending: 0.5,
    remaining: 11.5,
    availableToRequest: 11,
  });
});

test("기본휴가는 이월하지 않고 대기·승인 반차를 합산하며 추가휴가는 연도 내 공유한다", () => {
  const balance = monthlyLeave(12, 0.5, [
    { leave_date: "2026-11-01", status: "pending", days: 0.5 },
    { leave_date: "2026-11-02", status: "approved", days: 0.5 },
    { leave_date: "2026-12-01", status: "cancelled", days: 1 },
    { leave_date: "2026-12-02", status: "rejected", days: 1 },
  ]);
  assert.equal(currentAllowance(balance, 2026, "2026-11-03"), 0.5);
  assert.equal(currentAllowance(balance, 2026, "2026-12-03"), 1.5);
  assert.equal(allocateSelection(balance, ["2026-11-03"], 1).allowed, false);
  assert.deepEqual(allocateSelection(balance, ["2026-11-04","2026-12-02"], 0.5), { extraDays: 0.5, allowed: true });
  assert.equal(allocateSelection(balance, ["2026-12-02","2026-12-03"], 1).allowed, false);
  assert.deepEqual(monthlyLeave(2, 0, []).base, [0,0,0,0,0,0,0,0,0,0,1,1]);
});
