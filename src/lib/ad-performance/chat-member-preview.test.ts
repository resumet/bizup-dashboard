import assert from "node:assert/strict";
import test from "node:test";
import { chatMemberBaseline, previewChatEntries } from "./chat-member-preview";

test("연도 경계에서도 실제 전날과 전전날로 입장 수를 계산한다", () => {
  const baseline = chatMemberBaseline("2027-01-01", {
    "2026-12-30": { bizupDbCumulative: null, chatMembersCumulative: 100 },
    "2026-12-31": { bizupDbCumulative: null, chatMembersCumulative: 120 },
  });
  assert.equal(baseline.previousDate, "2026-12-31");
  assert.equal(baseline.previousCumulative, 120);
  assert.equal(baseline.previousEntries, 20);
  assert.equal(previewChatEntries("150", baseline.previousCumulative), 30);
  assert.equal(previewChatEntries("110", baseline.previousCumulative), -10);
});

test("미입력 날짜를 이전 기록이나 0명으로 대체하지 않는다", () => {
  const baseline = chatMemberBaseline("2026-11-29", {
    "2026-11-27": { bizupDbCumulative: null, chatMembersCumulative: 100 },
  });
  assert.equal(baseline.previousCumulative, null);
  assert.equal(baseline.previousEntries, null);
  assert.equal(previewChatEntries("150", baseline.previousCumulative), null);
  assert.equal(previewChatEntries("0", 0), 0);
  assert.equal(previewChatEntries("1,200", 100), 1100);
  for (const value of ["", " ", "-1", "1.5", "abc", "9007199254740992"]) {
    assert.equal(previewChatEntries(value, 100), null);
  }
});
