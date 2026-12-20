import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const root = resolve("public/editor");
const html = await readFile(resolve(root, "index.html"), "utf8");
assert(html.includes('<base href="/editor/"'), "editor assets must resolve from the /editor/ base path");
const configAt = html.indexOf("./claude-config.js");
const shimAt = html.indexOf("./claude-shim.js");
const appBundleAt = html.indexOf("./assets/index-");
assert(configAt >= 0 && shimAt > configAt && appBundleAt > shimAt, "config and shim must load before the editor bundle");
await readFile(resolve(root, "claude-shim.js"));
const assetDir = resolve(root, "assets");
const assetNames = await readdir(assetDir);
const referenced = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^" ]+)"/g)].map(match => match[1]);
for (const asset of referenced) await readFile(resolve(root, asset));
assert(assetNames.some(name => name.startsWith("cutout-")), "background removal runtime is missing");

const modelDir = resolve(root, "models/Xenova/modnet/onnx");
const [first, second] = await Promise.all([0, 1].map(async index => {
  const part = JSON.parse(await readFile(resolve(modelDir, `model-${index}.json`), "utf8"));
  assert.equal(typeof part.base64, "string");
  return Buffer.from(part.base64, "base64");
}));
const model = Buffer.concat([first, second]);
assert(model.byteLength > 20_000_000, `MODNet model unexpectedly small (${model.byteLength})`);
assert.equal(model.subarray(0, 2).toString("hex"), "0806", "MODNet file does not have the ONNX ModelProto signature");
const modelHash = createHash("sha256").update(model).digest("hex");
assert.equal(modelHash, "07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9", "MODNet model differs from the pinned upstream asset");
console.log(`Editor assets verified (${assetNames.length} files, ${model.byteLength} byte MODNet model, sha256 ${modelHash}).`);
