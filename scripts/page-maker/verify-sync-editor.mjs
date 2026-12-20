import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const temporaryRoot = await mkdtemp(join(tmpdir(), "page-maker-sync-"));
const source = join(temporaryRoot, "source");
const target = join(temporaryRoot, "public", "editor");
const script = resolve("scripts/page-maker/sync-editor.mjs");
try {
  await mkdir(join(source, "assets"), { recursive: true });
  await mkdir(join(target, "models/Xenova/modnet/onnx"), { recursive: true });
  await writeFile(join(source, "index.html"), '<!doctype html><html><head></head><body><script type="module" src="./assets/index-test.js"></script></body></html>');
  await writeFile(join(source, "assets/index-test.js"), '/* n as le, case`price`: className:`p-row`,children:[e.before&& */');
  await writeFile(join(target, "claude-shim.js"), "window.claude = {};");
  await writeFile(join(target, "models/Xenova/modnet/onnx/model-0.json"), "model-shard");

  const result = spawnSync(process.execPath, [script, source, target], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const html = await readFile(join(target, "index.html"), "utf8");
  assert(html.includes('<base href="/editor/" />'));
  assert(html.indexOf("./claude-config.js") < html.indexOf("./claude-shim.js"));
  assert(html.indexOf("./claude-shim.js") < html.indexOf('type="module"'));
  assert.equal(await readFile(join(target, "claude-shim.js"), "utf8"), "window.claude = {};");
  assert.equal(await readFile(join(target, "models/Xenova/modnet/onnx/model-0.json"), "utf8"), "model-shard");
  await stat(join(target, "assets/index-test.js"));
  const entry = html.match(/src="\.\/(assets\/index-price-\w+\.js)"/)[1];
  assert((await readFile(join(target, entry), "utf8")).includes("정가 위치"));
  console.log("Editor sync preserved the shim and model files and inserted bootstrap scripts in the correct order.");
} finally {
  const resolvedRoot = resolve(temporaryRoot);
  assert(resolvedRoot.startsWith(resolve(tmpdir()) + (process.platform === "win32" ? "\\" : "/")));
  await rm(resolvedRoot, { recursive: true, force: true });
}
