import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright-core";

const root = resolve("public/editor");
const executablePath = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean).find(existsSync);
assert(executablePath, "Set CHROME_PATH to an installed Chromium browser to run this local smoke check");
const mimeTypes = new Map([
  [".css", "text/css; charset=utf-8"], [".html", "text/html; charset=utf-8"],
  [".js", "application/javascript; charset=utf-8"], [".json", "application/json; charset=utf-8"],
  [".mjs", "application/javascript; charset=utf-8"], [".wasm", "application/wasm"],
  [".woff2", "font/woff2"], [".webp", "image/webp"], [".png", "image/png"],
]);
const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const relative = url.pathname.replace(/^\/editor\/?/, "") || "index.html";
  const file = resolve(root, relative);
  if (!file.startsWith(`${root}${sep}`) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end("Not found");
    return;
  }
  let body = readFileSync(file);
  if (file === resolve(root, "index.html")) body = Buffer.from(body.toString("utf8").replace(/\s*<script src="\.\/claude-(?:config\.js|shim\.js)"><\/script>/g, ""));
  response.writeHead(200, { "Content-Type": mimeTypes.get(extname(file)) ?? "application/octet-stream" }).end(body);
});

await new Promise((resolveListen, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolveListen); });
const address = server.address();
assert(address && typeof address === "object");
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/editor/index.html`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForFunction(() => !!document.querySelector("#root")?.firstElementChild, null, { timeout: 30_000 });
  const readProjects = () => page.evaluate(() => new Promise((resolveRead, reject) => {
    const open = indexedDB.open("lecture-page-maker");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction("projects", "readonly").objectStore("projects").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => { db.close(); resolveRead(request.result); };
    };
  }));
  const importProject = async project => {
    await page.getByRole("button", { name: "내 상세페이지" }).click();
    const library = page.getByRole("dialog", { name: "내 상세페이지" });
    await library.waitFor({ state: "visible", timeout: 5_000 });
    const fileChooserPromise = page.waitForEvent("filechooser", { timeout: 5_000 });
    await library.getByRole("button", { name: "파일 불러오기" }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: `${project.id}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
    });
    let imported;
    for (let attempt = 0; attempt < 20 && !imported; attempt += 1) {
      imported = (await readProjects()).find(row => row.name === project.name);
      if (!imported) await page.waitForTimeout(100);
    }
    assert(imported, `imported project ${project.name} should be present in IndexedDB`);
    return imported;
  };

  const existingPage = (await readProjects()).find(project => project.kind !== "thumb" && Array.isArray(project.blocks));
  assert(existingPage, "editor should create its initial detail page in IndexedDB");
  await page.getByRole("button", { name: "내 상세페이지" }).click();
  await page.locator(".new-kind.nk-thumb").getByRole("button", { name: "새로 만들기" }).click();
  let existingThumb;
  for (let attempt = 0; attempt < 20 && !existingThumb; attempt += 1) {
    existingThumb = (await readProjects()).find(project => project.kind === "thumb");
    if (!existingThumb) await page.waitForTimeout(100);
  }
  assert(existingThumb, `thumbnail project should be present after creating it; page=${(await page.locator("body").innerText()).slice(0, 300)}`);
  let importedPage = await importProject({
    ...existingPage,
    id: "json-import-detail-test",
    name: "가져오기 검증 상세페이지",
    kind: undefined,
    updatedAt: Date.now(),
    team: undefined,
    blocks: [...existingPage.blocks, existingThumb.blocks[0]],
  });
  assert.equal(importedPage.kind, "page", "JSON import without an explicit kind should default to detail page");
  for (let attempt = 0; attempt < 30 && importedPage.blocks.some(block => block.type === "cover"); attempt += 1) {
    await page.waitForTimeout(100);
    importedPage = (await readProjects()).find(row => row.name === "가져오기 검증 상세페이지") ?? importedPage;
  }
  assert(importedPage.blocks.every(block => block.type !== "cover"), "detail page import should not retain a cover block");

  const price = existingPage.blocks.find(block => block.type === "price");
  assert(price, "the initial project should provide a price block");
  await importProject({
    id: "legacy-price-test",
    name: "가격 위치 검증",
    kind: "page",
    updatedAt: Date.now(),
    blocks: [{
      ...price,
      data: {
        items: [
          { label: "A", before: "329", after: "279", unit: "만원" },
          { label: "B", before: "", after: "99", unit: "만원" },
        ],
      },
    }],
  });
  const rows = page.locator(".stage .p-row");
  const isStacked = () => rows.first().evaluate(row =>
    row.querySelector("s").getBoundingClientRect().bottom <=
    row.querySelector("strong").getBoundingClientRect().top + 1);
  assert.equal(await isStacked(), false, "legacy prices default to horizontal layout");
  await page.getByRole("button", { name: "할인가 위", exact: true }).click();
  assert(await isStacked(), "the original price should move above the discounted price");
  assert.equal(await rows.last().locator("s").count(), 0, "missing prices stay hidden");
  await page.waitForFunction(() => document.body.innerText.includes("저장됨"));
  await page.reload();
  assert(await isStacked(), "price position should survive a reload");
  await page.getByRole("button", { name: "할인가 왼쪽", exact: true }).click();
  assert.equal(await isStacked(), false);

  const importedThumb = await importProject({
    ...existingThumb,
    id: "json-import-thumb-test",
    name: "가져오기 검증 대표이미지",
    kind: "thumb",
    updatedAt: Date.now(),
    team: undefined,
  });
  assert.equal(importedThumb.kind, "thumb", "JSON import should preserve representative image kind");
  assert.equal(importedThumb.blocks.length, 1, "representative image import should contain only its cover block");
  assert.equal(importedThumb.blocks[0].type, "cover", "representative image import should preserve its cover block");
  assert.deepEqual(await page.getByRole("button", { name: "블록 추가" }).count(), 0, "imported representative image should open without detail blocks");
  assert.equal(await page.getByRole("textbox", { name: "상세페이지 이름" }).inputValue(), "가져오기 검증 대표이미지", "imported representative image should open in the editor");
  console.log("Editor JSON file import preserved page and thumb kinds, filtered detail cover blocks, and opened the thumbnail in the no-block-list editor.");
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
