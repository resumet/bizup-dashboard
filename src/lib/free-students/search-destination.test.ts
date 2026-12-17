import assert from "node:assert/strict";
import test from "node:test";
import { resolveApplicantSearchRow } from "./search-destination";

const revision = "f955b326-dee2-4659-88c0-b368a819102a";
const nextRevision = "4fbd2882-c4c0-4ebc-8795-276cad37371a";
const rows = Array.from({ length: 125 }, (_, index) => ({
  username: index === 1 || index === 117 ? "합성동명이인" : "기타표본",
  email: "entry-" + index + "@fixture.invalid",
}));

test("명단 100번째 뒤의 동명이인도 검색 결과의 행과 버전으로 정확히 선택한다", () => {
  const snapshot = { rows, search_revision: revision };
  assert.equal(resolveApplicantSearchRow("1", revision, snapshot), 0);
  assert.equal(resolveApplicantSearchRow("2", revision, snapshot), 1);
  assert.equal(resolveApplicantSearchRow("118", revision, snapshot), 117);
  assert.equal(resolveApplicantSearchRow("125", revision, snapshot), 124);
  for (const reordered of [rows.slice().reverse(), rows.slice(1)]) {
    const current = { rows: reordered, search_revision: nextRevision };
    assert.equal(resolveApplicantSearchRow("118", revision, current), null);
    assert.equal(resolveApplicantSearchRow("118", nextRevision, current), 117);
  }
});

test("잘못된 행 번호나 명단 버전은 다른 신청자로 연결하지 않는다", () => {
  const snapshot = { rows, search_revision: revision };
  for (const row of [undefined, "", "0", "-3", "126", "1.5", "2e1", "2x", "9999999999999999999999999"]) {
    assert.equal(resolveApplicantSearchRow(row, revision, snapshot), null, row);
  }
  for (const token of [undefined, "", "invalid-version", nextRevision]) {
    assert.equal(resolveApplicantSearchRow("1", token, snapshot), null);
  }
  assert.equal(resolveApplicantSearchRow("1", revision, null), null);
  assert.equal(resolveApplicantSearchRow("1", revision, {rows}), null);
  assert.equal(resolveApplicantSearchRow("1", "invalid-version", {rows, search_revision:"invalid-version"}), null);
  assert.equal(resolveApplicantSearchRow("1", revision, {rows:[], search_revision:revision}), null);
});
