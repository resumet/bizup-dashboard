import assert from "node:assert/strict";
import test from "node:test";
import type { RosterRow } from "@/lib/jobs/types";
import { compareSystemNovaStudents, dashboardComparisonStudents, markSystemNovaEmployees, type ComparisonStudent } from "./systemnova-comparison";
import { resolvePaidCourseId } from "./systemnova-course-link";

function payer(name: string, phone = "", email = ""): ComparisonStudent {
  return { name, phone, email, source: "결제자" };
}

test("유료 명단의 결제자와 별도 수신자를 모두 포함하고 전액환불자는 제외한다", () => {
  const row: RosterRow = { id: "r1", normalizedPhone: "01012345678", sourceRowNumber: 1, isDuplicate: false,
    groupChatJoined: false, isExtraParticipant: false, isManuallyAdded: false, memo: "비공개",
    values: { courseName: "강의", customerName: "결제한 분", phone: "", email: "payer@example.test", optionName: "", referrer: "", source: "", adMedia: "",
      hasDifferentStudent: true, studentName: "수강하는 분", studentPhone: "010-9876-5432" } };
  const rows = [row, { ...row, id: "r2", values: { ...row.values, refundedAt: "2026-12-01" } },
    { ...row, id: "r3", values: { ...row.values, customerName: "부분환불", refundedAt: "2026-12-01", partialRefunded: true, hasDifferentStudent: false } }];
  const people = dashboardComparisonStudents(rows);
  assert.deepEqual(people.map(p => [p.name, p.source, p.email]), [
    ["결제한 분", "결제자", "payer@example.test"], ["수강하는 분", "수신 수강생", ""], ["부분환불", "결제자", "payer@example.test"],
  ]);
  assert.ok(!JSON.stringify(people).includes("비공개"));
});

test("중복 주문을 한 명으로 모으고 국가번호·이메일·고유 이름을 사용해 양방향 차이를 찾는다", () => {
  const dashboard = [payer("홍 길동", "+82 10-1234-5678"), payer("홍길동", "01012345678", "hong@example.test"),
    payer("영문 이름", "", " One@Example.Test "), payer("고유이름"), payer("대시보드만", "01022221111")];
  const nova = [payer("수정한이름", "010-1234-5678"), payer("다른표기", "", "one@example.test"), payer("고유 이름", "01055556666"), payer("노바만")];
  const before = structuredClone(dashboard);
  const result = compareSystemNovaStudents(dashboard, nova);
  assert.equal(result.dashboardCount, 4);
  assert.equal(result.systemNovaCount, 4);
  assert.equal(result.matchedCount, 3);
  assert.deepEqual(result.dashboardOnly.map(s => s.name), ["대시보드만"]);
  assert.deepEqual(result.systemNovaOnly, [{ ...nova[3], source: "시스템노바" }]);
  assert.deepEqual(dashboard, before);
});

test("동명이인·충돌하는 연락처는 이름으로 짝짓지 않고 공유 전화번호의 가족도 각각 센다", () => {
  const dashboard = [payer("가족하나", "01012345678"), payer("가족둘", "01012345678"),
    payer("동명", "01011111111"), payer("동명", "01022222222"), payer("충돌", "01033333333", "shared@example.test")];
  const nova = [payer("가족둘", "+821012345678"), payer("동명"), payer("충돌", "01044444444", "shared@example.test")];
  const result = compareSystemNovaStudents(dashboard, nova);
  assert.equal(result.matchedCount, 1);
  assert.deepEqual(result.dashboardOnly.map(s => s.name), ["가족하나", "동명", "동명", "충돌"]);
  assert.deepEqual(result.systemNovaOnly.map(s => s.name), ["동명", "충돌"]);
});

test("빈 명단도 다른 쪽의 모든 수강생을 돌려준다", () => {
  assert.equal(compareSystemNovaStudents([], [payer("노바만")]).systemNovaOnly.length, 1);
  assert.equal(compareSystemNovaStudents([payer("대시보드만")], []).dashboardOnly.length, 1);
});

test("시스템노바에만 있는 수강생 중 임직원으로 확인된 행에만 표시한다", () => {
  const common = payer("양쪽 수강생", "01010001000");
  const dashboardStudent = payer("결제자", "01020002000");
  const unmatched = [payer("직원 가"), payer("일반 수강생"), payer("직원 나")];
  const result = compareSystemNovaStudents([common, dashboardStudent], [common, ...unmatched]);
  const original = structuredClone(result);
  const marked = markSystemNovaEmployees(result, new Set([0, 2]));
  assert.deepEqual(marked, {
    ...original,
    systemNovaOnly: [
      { ...original.systemNovaOnly[0], isEmployee: true },
      original.systemNovaOnly[1],
      { ...original.systemNovaOnly[2], isEmployee: true },
    ],
  });
  assert.deepEqual(result, original);
  assert.deepEqual(markSystemNovaEmployees(result, new Set()), original);
});

test("등록된 유료 강의 및 허용된 단축 주소에서만 ID를 찾는다", async () => {
  const id = "07b1a4b0-8b92-4603-a171-1502b5ff1271";
  const target = `https://www.bizupclass.com/courses/${id}?utm_source=sns`;
  assert.equal(await resolvePaidCourseId(target), id);
  assert.equal(await resolvePaidCourseId(`https://admin.systemnova.co.kr/courses/${id}/students`), id);
  assert.equal(await resolvePaidCourseId(`https://www.bizupclass.com/free-courses/${id}`), null);
  let calls = 0;
  const next = (location: string) => async (url: RequestInfo | URL, options?: RequestInit) => {
    calls++;
    assert.equal(new URL(String(url)).origin, "https://m.site.naver.com");
    assert.equal(options?.redirect, "manual");
    assert.equal(options?.headers, undefined);
    return new Response(null, { status: 302, headers: { location } });
  };
  assert.equal(await resolvePaidCourseId("https://m.site.naver.com/abcd", next(target)), id);
  assert.equal(await resolvePaidCourseId("https://m.site.naver.com/abcd", next("https://other.example/path")), null);
  assert.equal(await resolvePaidCourseId("https://other.example", next(target)), null);
  assert.equal(await resolvePaidCourseId("https://user@m.site.naver.com/abcd", next(target)), null);
  assert.equal(calls, 2);
});
