import assert from "node:assert/strict";
import test from "node:test";
import { attribution, isLandingImageUrl } from "./model";

test("편집한 랜딩 폴더에 업로드된 WebP와 GIF를 저장할 수 있다", () => {
  const folder = "https://storage.example.com/images/workspace/course/ad-landings/google/";
  const filename = "ed75210f-a3a9-4d41-8a8b-ae5d4889e453";
  for (const extension of ["webp", "gif"]) {
    assert.ok(isLandingImageUrl(folder + filename + "." + extension, folder));
  }
  assert.equal(isLandingImageUrl(folder.replace("/google/", "/domestic/") + filename + ".gif", folder), false);
  assert.equal(isLandingImageUrl(folder + filename + ".gif.html", folder), false);
});

test("국내 랜딩은 광고 매체와 지면을 카카오 인증과 독립적으로 보존한다", () => {
  for (const source of ["naver","kakao"]) {
    assert.deepEqual(attribution("domestic",new URLSearchParams({utm_source:source,utm_medium:"paid",utm_campaign:"winter",utm_content:"feed"})),
      {source,medium:"paid",campaign:"winter",placement:"feed"});
  }
  assert.equal(attribution("google",new URLSearchParams("utm_source=google")).source,"google");
  assert.equal(attribution("domestic",new URLSearchParams()).source,"unknown");
  assert.equal(attribution("domestic",new URLSearchParams("utm_source=google")).source,"unknown");
});
