import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { uploadLandingImage } from "./upload";

test("GIF 업로드는 프레임과 재생 시간을 유지한 WebP를 저장한다", async () => {
  const gif = await sharp(Buffer.from([255, 0, 0, 0, 0, 255]), {
    raw: { width: 1, height: 2, channels: 3, pageHeight: 1 },
  }).gif({ delay: [100, 250], loop: 3 }).toBuffer();
  let uploaded: ArrayBuffer | undefined;
  const client = createClient("https://storage.example.com", "test-key", {
    global: { fetch: async (url, init) => {
      const request = new Request(url, init);
      assert.equal(request.headers.get("content-type"), "image/webp");
      uploaded = await request.arrayBuffer();
      return Response.json({ Key: "image.webp" });
    } },
  });
  const url = await uploadLandingImage(new File([new Uint8Array(gif)], "detail.gif", { type: "image/gif" }),
    client.storage.from("images"), "workspace", "course", "google");
  assert.match(url, /\.webp$/);
  assert.ok(uploaded);
  const metadata = await sharp(Buffer.from(uploaded), { animated: true }).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.pages, 2);
  assert.deepEqual(metadata.delay, [100, 250]);
  assert.equal(metadata.loop, 3);
});
