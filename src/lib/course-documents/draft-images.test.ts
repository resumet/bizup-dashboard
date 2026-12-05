import assert from "node:assert/strict";
import test from "node:test";
import type { CourseDocumentBlock } from "./types";
import { documentImageUrls, uploadDraftImages } from "./draft-images";
import { courseDocumentContentSchema } from "./validation";

const attached = new File(["image"], "image.png", { type: "image/png" });
const files = new Map([["blob:attached", attached], ["blob:removed", attached]]);
const stored = "https://example.test/retained.webp";
const uploaded = "https://example.test/new.webp";
const blocks: CourseDocumentBlock[] = [
  { id: crypto.randomUUID(), type: "image", url: stored, alt: "원본" },
  { id: crypto.randomUUID(), type: "rich_text", content: { type: "blockquote", content: [
    { type: "image", attrs: { src: "blob:attached", alt: "내용" } },
  ] } },
  { id: crypto.randomUUID(), type: "image", url: "blob:attached", alt: "복제" },
];

test("저장 시 남아 있는 첨부만 한 번 올리고 중첩 이미지와 같은 파일의 모든 참조를 변경한다", async () => {
  const calls: File[] = [];
  const result = await uploadDraftImages(blocks, files, async file => { calls.push(file); return uploaded; });
  assert.deepEqual(calls, [attached]);
  assert.deepEqual(result.uploads, new Map([["blob:attached", uploaded]]));
  assert.deepEqual(documentImageUrls(result.blocks), new Set([stored, uploaded]));
  assert.deepEqual(documentImageUrls(blocks), new Set([stored, "blob:attached"]));
  assert.ok(courseDocumentContentSchema.safeParse(result.blocks).success);
});

test("삭제한 임시 첨부와 외부 URL은 업로드하지 않고 실제 업로드 실패 시 초안을 보존한다", async () => {
  const original = blocks.slice(0, 1);
  const untouched = await uploadDraftImages(original, files, async () => assert.fail("삭제한 이미지 업로드"));
  assert.equal(untouched.blocks, original);
  await assert.rejects(uploadDraftImages(blocks, files, async () => { throw new Error("업로드 실패"); }), /업로드 실패/);
  assert.ok(documentImageUrls(blocks).has("blob:attached"));
  await assert.rejects(uploadDraftImages(blocks, new Map(), async () => uploaded), /다시 첨부/);
});
