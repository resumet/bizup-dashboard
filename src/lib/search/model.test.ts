import assert from "node:assert/strict";
import test from "node:test";
import { orderSearchHits, type SearchHit } from "./model";

const baseHit: SearchHit = {
  source_type: "course",
  source_id: "fixture",
  title: "테스트 강의",
  snippet: "요약",
  url: "/services/course-operations/fixture",
  score: 1,
};

test("결과 수 제한 전에 같은 종류·원본의 가장 높은 점수 결과를 남긴다", () => {
  const stronger = { ...baseHit, score: 5, snippet: "가장 잘 일치한 본문" };
  const otherType: SearchHit = { ...baseHit, source_type: "teacher", score: 3, url: "/services/instructors/fixture" };
  const result = orderSearchHits([baseHit, otherType, stronger, { ...baseHit, source_id: "other" }], 2);
  assert.deepEqual(result, [stronger, otherType]);
});

test("모든 결과 제목과 요약에서 이메일·연락처·비공개 URL 원문을 제거한다", () => {
  const markers = ["qa-search@example.invalid", "010-0000-0000", "01000000000", "+82 10 0000 0000", "https://example.invalid/private-fixture"];
  for (const value of markers) {
    const [result] = orderSearchHits([{ ...baseHit, title: "검색 대상 " + value, snippet: "정보 " + value }], 1);
    assert.equal(result.title.includes(value), false);
    assert.equal(result.snippet.includes(value), false);
    assert.equal(result.url, baseHit.url);
  }
});
