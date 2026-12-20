import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

const output = resolve("public/editor/models/Xenova/modnet/onnx");
const url = "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx";
const expectedSha256 = "07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9";
const response = await fetch(url);
if (!response.ok) throw new Error(`MODNet model download failed: ${response.status}`);
const bytes = new Uint8Array(await response.arrayBuffer());
if (bytes.byteLength < 20_000_000) throw new Error(`Unexpected model size: ${bytes.byteLength}`);
const sha256 = createHash("sha256").update(bytes).digest("hex");
if (sha256 !== expectedSha256) throw new Error(`MODNet model checksum mismatch: ${sha256}`);
const base64 = Buffer.from(bytes).toString("base64");
const half = Math.floor(base64.length / 2 / 4) * 4;
await mkdir(output, { recursive: true });
await Promise.all([base64.slice(0, half), base64.slice(half)].map((part, index) =>
  writeFile(resolve(output, `model-${index}.json`), JSON.stringify({ base64: part }))));
console.log(`Wrote MODNet model shards (${bytes.byteLength} bytes) to ${output}`);
