import assert from "node:assert/strict";
import test from "node:test";
import { creativeMediaFromWorkbook, creativeMediaKey } from "./media";

test("캠페인명이 없는 메타 소재는 광고 ID로 성과 원본과 연결한다", () => {
  const media = creativeMediaFromWorkbook([
    { sheet: "campaignList_raw", data: [["webinarName", "condition"], ["초코라떼웨비나", "chocolatte"]] },
    { sheet: "meta_api_raw", data: [["ad_id", "campaign_name"], ["123", "2701_chocolatte"]] },
    { sheet: "meta_creatives_raw", data: [["ad_id", "ad_name", "instagram_permalink", "image_url"], ["123", "소재01", "https://www.instagram.com/reel/abc/", "https://example.com/image.jpg"]] },
  ]);
  assert.deepEqual(media[creativeMediaKey({ platform: "meta", webinar: "초코라떼웨비나", ad: "소재01" })],
    { name: "소재01", url: "https://www.instagram.com/reel/abc/", image: "https://example.com/image.jpg" });
});

test("같은 소재명도 매체와 웨비나별로 구분하고 명시한 영상 링크를 우선한다", () => {
  const book = [
    { sheet: "campaignList_raw", data: [["webinarName", "condition"], ["강사A웨비나", "teacherA"]] },
    { sheet: "gads_creatives_raw", data: [["campaign_name", "ad_name", "youtube_urls", "image_url"], ["teacherA campaign", "소재1", "https://youtu.be/abcdefghijk", "https://example.com/a.jpg"]] },
    { sheet: "creative_links", data: [["webinar", "meta", "", "google", "", "url"], ["강사A웨비나", "", "", "소재1", "", "https://drive.google.com/file/d/video/preview"], ["강사B웨비나", "소재1", "", "", "", "https://example.com/b.jpg"], ["강사C웨비나", "소재1", "", "", "", "javascript:alert(1)"]] },
  ];
  const media = creativeMediaFromWorkbook(book);
  assert.equal(media[creativeMediaKey({ platform: "google", webinar: "강사A웨비나", ad: "소재1" })].url, "https://drive.google.com/file/d/video/preview");
  assert.equal(media[creativeMediaKey({ platform: "google", webinar: "강사A웨비나", ad: "소재1" })].image, "https://example.com/a.jpg");
  assert.equal(Object.keys(media).length, 2);
  assert.deepEqual(creativeMediaFromWorkbook([]), {});
});
