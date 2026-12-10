import assert from "node:assert/strict";
import test from "node:test";
import { instagramUploadLinkInput } from "./instagram-upload-input";

const row = { action: "save-upload-links", courseId: "00000000-0000-4000-8000-000000000001", position: 1 };
const reel = "https://www.instagram.com/reel/example";
const columns = (edits: Record<string, unknown>) => instagramUploadLinkInput.parse({ ...row, ...edits }).columns;

test("주소 변경과 DM 없음 변경은 상대 필드를 덮어쓰지 않고 명시한 해제만 반영한다", () => {
  assert.deepEqual(columns({ uploadedUrl: reel }), { uploaded_url: reel });
  assert.deepEqual(columns({ dmNotRequired: true }), { dm_not_required: true });
  assert.deepEqual(columns({ uploadedUrl: "", dmNotRequired: false }), { uploaded_url: "", dm_not_required: false });
  assert.equal(instagramUploadLinkInput.safeParse(row).success, false);
});

test("DM 없는 릴스는 구버전 화면이 보낸 자유 텍스트를 보존하고 공개 문서 주소는 저장한다", () => {
  assert.deepEqual(columns({ uploadedUrl: reel, dmNotRequired: true, dmMaterial: "메시지로 직접 전달" }), {
    uploaded_url: reel, dm_not_required: true,
  });
  assert.deepEqual(columns({ dmNotRequired: false, dmMaterial: "https://example.com/article/guide" }), {
    dm_not_required: false, dm_material: "https://example.com/article/guide",
  });
  assert.throws(() => columns({ dmNotRequired: false, dmMaterial: "링크 형식 오류" }));
});
