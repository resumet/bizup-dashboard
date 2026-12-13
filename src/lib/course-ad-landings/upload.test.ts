import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { uploadLandingImage } from "./upload";

function mockStorage() {
  const uploads: { type: string | null; bytes: Buffer }[] = [];
  const client = createClient("https://storage.example.com", "test-key", {
    global: { fetch: async (url, init) => {
      const request = new Request(url, init);
      uploads.push({ type: request.headers.get("content-type"), bytes: Buffer.from(await request.arrayBuffer()) });
      return Response.json({ Key: new URL(request.url).pathname });
    } },
  });
  return { bucket: client.storage.from("images"), uploads };
}

async function animatedGif(pages: number) {
  const pixels = Buffer.alloc(pages * 3);
  for (let frame = 0; frame < pages; frame++) pixels[frame * 3 + frame % 2] = 255;
  return sharp(pixels, { raw: { width: 1, height: pages, channels: 3, pageHeight: 1 } })
    .gif({ delay: Array.from({ length: pages }, (_, frame) => frame % 2 === 0 ? 100 : 250), loop: 3 }).toBuffer();
}

async function gifWithCanvas(width: number, height: number, pages: number) {
  const gif = await animatedGif(pages);
  gif.writeUInt16LE(width, 6);
  gif.writeUInt16LE(height, 8);
  // GIF frames may update a small rectangle. Anchor one at the far edge of the logical screen.
  const firstFrame = gif.indexOf(0x2c);
  assert.ok(firstFrame > 0);
  gif.writeUInt16LE(width - 1, firstFrame + 1);
  gif.writeUInt16LE(height - 1, firstFrame + 3);
  return gif;
}

function upload(bytes: Buffer, type: string, storage: ReturnType<typeof mockStorage>) {
  const file = new File([new Uint8Array(bytes)], `detail.${type.split("/")[1]}`, { type });
  return uploadLandingImage(file, storage.bucket, "workspace", "course", "google");
}

test("GIF 업로드는 프레임과 재생 시간을 유지한 WebP를 저장한다", async () => {
  const storage = mockStorage();
  const url = await upload(await animatedGif(2), "image/gif", storage);
  assert.match(url, /\.webp$/);
  assert.equal(storage.uploads.length, 1);
  assert.equal(storage.uploads[0].type, "image/webp");
  const metadata = await sharp(storage.uploads[0].bytes, { animated: true }).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.pages, 2);
  assert.deepEqual(metadata.delay, [100, 250]);
  assert.equal(metadata.loop, 3);
});

test("프레임 합계가 6천만 픽셀을 넘는 GIF는 원본 애니메이션으로 저장한다", async () => {
  const gif = await gifWithCanvas(1400, 900, 48);
  const storage = mockStorage();
  const url = await upload(gif, "image/gif", storage);
  assert.match(url, /\.gif$/);
  assert.equal(storage.uploads.length, 1);
  assert.equal(storage.uploads[0].type, "image/gif");
  assert.deepEqual(storage.uploads[0].bytes, gif);
});

test("정지 PNG는 기존 WebP로 저장한다", async () => {
  const png = await sharp({ create: { width: 12, height: 8, channels: 3, background: "#fff" } }).png().toBuffer();
  const storage = mockStorage();
  assert.match(await upload(png, "image/png", storage), /\.webp$/);
  assert.equal(storage.uploads[0].type, "image/webp");
  const metadata = await sharp(storage.uploads[0].bytes).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 12);
  assert.equal(metadata.height, 8);
});

test("한 프레임이 6천만 픽셀을 넘거나 손상된 GIF는 한글 오류로 거절하고 저장하지 않는다", async () => {
  const storage = mockStorage();
  for (const gif of [await gifWithCanvas(8000, 7600, 2), Buffer.from("GIF89a")]) {
    await assert.rejects(upload(gif, "image/gif", storage), /[가-힣]/);
  }
  assert.equal(storage.uploads.length, 0);
});
