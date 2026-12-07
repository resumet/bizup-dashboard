import assert from "node:assert/strict";
import test from "node:test";
import { emptyGuideShareCard, guideShareMetadata } from "./share-card";

test("공유 제목, 설명, 버전이 지정된 공개 이미지가 두 종류의 공유 카드에 반영된다", () => {
  const page = { title: "내부 제목", version: 2, shareCard: { title: "공유 제목", description: "강의 소개", imagePath: "/photo" } };
  const metadata = guideShareMetadata(page, "token");
  assert.equal(metadata.openGraph?.title, "공유 제목");
  assert.equal(metadata.twitter?.description, "강의 소개");
  assert.deepEqual(metadata.twitter?.images, metadata.openGraph?.images);
  assert.match(JSON.stringify(metadata.openGraph?.images), /\/public\/guide-pages\/token\/share-image\?v=2/);
  const legacy = guideShareMetadata({ ...page, shareCard: emptyGuideShareCard }, "token");
  assert.equal(legacy.openGraph?.title, "내부 제목");
  assert.deepEqual(legacy.openGraph?.images, []);
});
