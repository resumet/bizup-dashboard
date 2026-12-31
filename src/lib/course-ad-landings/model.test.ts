import assert from "node:assert/strict";
import test from "node:test";
import { attribution, freeChatUrl, isLandingImageUrl, paidLinkQuery, landingTrackingQuery, signupBase, signupLink, signupSource } from "./model";

test("신청 링크는 기존 추적값을 덮어쓰고 매체별 자동 신청 주소를 생성한다", () => {
  const base = "https://www.bizupclass.com/free-courses/fa51c466-5177-430b-b1b8-9aa391341fa2";
  assert.equal(signupLink(base,"naver"), base+"?channel=ownpaid&media=BOWshA&auto_click=true");
  assert.equal(signupLink(base+"?media=old&media=old&channel=old&auto_click=false&ref=prod#top","kakao"),
    base+"?ref=prod&channel=ownpaid&media=f8eeLc&auto_click=true#top");
  assert.equal(signupLink(base,"google"),base+"?channel=ownpaid&media=google&auto_click=true");
  for (const url of [base.replace(".com",".com.example.org"),"javascript:alert(1)",base+"/other",base.replace("https","http")]) {
    assert.equal(signupBase(url),"");
  }
});

test("유효한 광고 유입을 우선하고 잘못된 매체는 해당 랜딩의 기본 매체로 처리한다", () => {
  assert.equal(signupSource("domestic","naver",paidLinkQuery("kakao")),"kakao");
  assert.equal(signupSource("domestic","kakao",paidLinkQuery("naver")),"naver");
  assert.equal(signupSource("domestic","kakao",paidLinkQuery("google")),"kakao");
  assert.equal(signupSource("google","naver",paidLinkQuery("naver")),"google");
  assert.equal(signupSource("domestic"),"naver");
});

test("신청 완료 시 저장된 짧은 주소만 허용한다", () => {
  for (const link of ["https://bizup.im/example", "https://m.site.naver.com/example"]) {
    assert.equal(freeChatUrl(link), link);
  }
  for (const link of [null, "https://open.kakao.com/o/example", "https://bizup.im.example.org/test", "javascript:alert(1)"]) {
    assert.equal(freeChatUrl(link), "");
  }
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
