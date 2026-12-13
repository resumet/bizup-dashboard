import assert from "node:assert/strict";
import test from "node:test";
import { FREE_CHAT_TYPE_KEY, ISSUABLE_COURSE_LINKS, isChatShortLinkField, isIssuableCourseLinkField } from "./types";

test("강의 링크 관리의 발급 대상이 각각의 원본 주소와 연결된다", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(ISSUABLE_COURSE_LINKS).map(([field, row]) => [field, row.sourceField])), {
    googleAdShortLink: "googleAdLink",
    kakaoAdShortLink: "kakaoAdLink",
    naverAdShortLink: "naverAdLink",
    landingPageQrLink: "landingPageLink",
    googleLandingPageQrLink: "googleLandingPageLink",
    paymentLink: "basicPaymentPageLink",
    freeGiftShortLink: "freeGiftLink",
    paymentGuideShortLink: "paymentGuideLink",
    replayGuideShortLink: "replayGuideLink",
    freeKakaoRoom1ShortLink: "freeKakaoRoom1Link",
    freeKakaoRoom2ShortLink: "freeKakaoRoom2Link",
    communicationRoomShortLink: "communicationRoomLink",
  });
  assert.equal(FREE_CHAT_TYPE_KEY, "free_chat");
  assert.equal(isChatShortLinkField("freeKakaoRoom2ShortLink"), true);
  assert.equal(isIssuableCourseLinkField("youtubeLiveLink"), false);
  assert.equal(isIssuableCourseLinkField("courseViewingLink"), false);
});
