import test from "node:test";
import assert from "node:assert/strict";
import { ErpOrderError, fetchErpOrderWorkbook, matchErpInstructor, verifyErpRowCount } from "./server";

test("ERP 명단에서 강사 실명을 우선하고, 이름이 없으면 등록한 닉네임을 정확히 대조한다", () => {
  const labels = ["전체", "김강사", "김강사쌤", "온라인 선생님"];
  assert.equal(matchErpInstructor(labels, { instructorName: "김강사", instructorNickname: "온라인 선생님" }), 1);
  assert.equal(matchErpInstructor(labels, { instructorName: "박강사", instructorNickname: " 온라인  선생님 " }), 3);
  for (const name of ["전체", "김", "미등록"]) {
    assert.throws(() => matchErpInstructor(labels, { instructorName: name }), ErpOrderError);
  }
  assert.throws(() => matchErpInstructor(["김강사", "김강사 "], { instructorName: "김강사" }), /여러 명/u);
});

test("ERP 전체 건수는 분할결제를 통합하기 전 원본 행을 기준으로 확인한다", () => {
  const matrix = [["결제 현황"], ["주문항목명", "결제ID"], ["강의", "P01"], [], ["강의", "P02"]];
  assert.doesNotThrow(() => verifyErpRowCount(matrix, 2));
  assert.throws(() => verifyErpRowCount(matrix, 29), /건수가 일치하지/u);
  assert.throws(() => verifyErpRowCount([["오류"], ["다운로드 실패"]], 2), /건수가 일치하지/u);
});

test("유효하지 않은 기간과 빈 강사로는 로그인이나 전체 강사 조회를 시작하지 않는다", async () => {
  for (const [startDate, endDate] of [["2026-02-30", "2026-03-01"], ["2026-11-15", "2026-11-14"]]) {
    await assert.rejects(fetchErpOrderWorkbook({ instructorName: "강사", startDate, endDate }), /시작일과 종료일/u);
  }
  await assert.rejects(fetchErpOrderWorkbook({ instructorName: "", startDate: "2026-12-01", endDate: "2026-12-13" }), /강사명을 입력/u);
});
