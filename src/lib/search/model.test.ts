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

const displayCases = [
  { label: "등호 뒤 이메일", text: "담당=qa-test@example.invalid", fragments: ["qa-test", "example.invalid"] },
  { label: "인트라넷 주소", text: "지원 qa-test@intranet", fragments: ["qa-test", "intranet"] },
  { label: "전각·제로폭 연락처", text: "ｑａ－ｔｅｓｔ＠ｅｘａｍ\u200bｐｌｅ．ｉｎｖａｌｉｄ ０１０－００００－２４６８", fragments: ["qa-test", "example.invalid", "2468"] },
  { label: "대표번호", text: "고객센터 1588-0000", fragments: ["1588", "0000"] },
  { label: "토큰과 비공개 링크", text: "access_token=synthetic-token-value https://example.invalid/hidden-fixture?key=internal-test-key", fragments: ["synthetic-token-value", "example.invalid", "hidden-fixture", "internal-test-key"] },
];

for (const { label, text, fragments } of displayCases) {
  test(`검색 결과 제목·요약의 ${label} 마스킹과 표시 정보 보존`, () => {
    const allowed = "가상강사 2026-12-18 1,234,567원";
    const href = "/services/course-wbs?courseId=fixture&task=task-1";
    const [result] = orderSearchHits([{ ...baseHit, title: allowed + " " + text, snippet: text + " " + allowed, url: href }], 1);
    for (const field of [result.title,result.snippet]) {
      const visible = field.normalize("NFKC").replace(/\p{Cf}/gu,"").toLowerCase();
      for (const fragment of fragments) assert.equal(visible.includes(fragment),false);
      assert.ok(field.includes(allowed));
    }
    assert.equal(result.url,href);
  });
}
