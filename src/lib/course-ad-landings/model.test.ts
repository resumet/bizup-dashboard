import assert from "node:assert/strict";
import test from "node:test";
import { attribution, freeChatUrl, isLandingImageUrl, paidLinkQuery, landingTrackingQuery } from "./model";

test("신청 완료 시 무료 단톡방 1을 우선하고 잘못된 링크는 건너뛴다", () => {
  const first = "https://open.kakao.com/o/example";
  const second = "https://bizup.im/example";
  assert.equal(freeChatUrl(first, second), first);
  assert.equal(freeChatUrl(null, second), second);
  assert.equal(freeChatUrl("https://open.kakao.com.example.org/o/chat", second), second);
  assert.equal(freeChatUrl("javascript:alert(1)", "", null), "");
});

test("비즈업 공통 유료 매체 코드를 정확히 생성하고 강의 랜딩에 귀속한다", () => {
  for (const [variant, source, code] of [
    ["google", "google", "google"], ["domestic", "kakao", "f8eeLc"], ["domestic", "naver", "BOWshA"],
  ] as const) {
    const query = paidLinkQuery(source);
    assert.equal(query.toString(), "channel=ownpaid&media=" + code);
    query.set("utm_source", "other");
    assert.deepEqual(attribution(variant, query), {
      source, medium: "paid", campaign: "ownpaid", placement: code,
    });
  }
  assert.equal(attribution("domestic", new URLSearchParams("channel=ownpaid&media=bowsha")).source, "unknown");
  assert.equal(attribution("google", paidLinkQuery("kakao")).source, "unknown");
});

test("편집한 랜딩 폴더에 업로드된 WebP와 GIF를 저장할 수 있다", () => {
  const folder = "https://storage.example.com/images/workspace/course/ad-landings/google/";
  const filename = "ed75210f-a3a9-4d41-8a8b-ae5d4889e453";
  for (const extension of ["webp", "gif"]) {
    assert.ok(isLandingImageUrl(folder + filename + "." + extension, folder));
  }
  assert.equal(isLandingImageUrl(folder.replace("/google/", "/domestic/") + filename + ".gif", folder), false);
  assert.equal(isLandingImageUrl(folder + filename + ".gif.html", folder), false);
});

test("구형 UTM 링크는 매체로 분류하거나 신청 주소에 전달하지 않는다", () => {
  const old = { utm_source: "google", utm_medium: "paid", utm_campaign: "winter", utm_content: "feed" };
  assert.deepEqual(attribution("google", new URLSearchParams(old)), {
    source: "unknown", medium: "", campaign: "", placement: "",
  });
  assert.equal(landingTrackingQuery(old).size, 0);
  assert.equal(landingTrackingQuery({ ...old, channel: "ownpaid", media: "google" }).toString(), paidLinkQuery("google").toString());
});
