import assert from "node:assert/strict";
import test from "node:test";
import { attribution } from "./model";

test("국내 랜딩은 광고 매체와 지면을 카카오 인증과 독립적으로 보존한다", () => {
  for (const source of ["naver","kakao"]) {
    assert.deepEqual(attribution("domestic",new URLSearchParams({utm_source:source,utm_medium:"paid",utm_campaign:"winter",utm_content:"feed"})),
      {source,medium:"paid",campaign:"winter",placement:"feed"});
  }
  assert.equal(attribution("google",new URLSearchParams("utm_source=google")).source,"google");
  assert.equal(attribution("domestic",new URLSearchParams()).source,"unknown");
  assert.equal(attribution("domestic",new URLSearchParams("utm_source=google")).source,"unknown");
});
