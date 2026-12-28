import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { basename, extname, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";

const root = resolve("public/editor");
const chromeCandidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const executablePath = chromeCandidates.find(existsSync);
assert(executablePath, "Set CHROME_PATH to an installed Chromium browser to run this local smoke check");

const mimeTypes = new Map([
  [".css", "text/css; charset=utf-8"], [".gif", "image/gif"], [".html", "text/html; charset=utf-8"],
  [".js", "application/javascript; charset=utf-8"], [".json", "application/json; charset=utf-8"],
  [".mjs", "application/javascript; charset=utf-8"], [".png", "image/png"], [".svg", "image/svg+xml"],
  [".wasm", "application/wasm"], [".webp", "image/webp"], [".woff2", "font/woff2"],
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
  if (file === resolve(root, "index.html")) {
    body = Buffer.from(body.toString("utf8").replace(/\s*<script src="\.\/claude-(?:config\.js|shim\.js)"><\/script>/g, ""));
  }
  response.writeHead(200, { "Content-Type": mimeTypes.get(extname(file)) ?? "application/octet-stream" });
  response.end(body);
});

await new Promise((resolveListen, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolveListen);
});
const address = server.address();
assert(address && typeof address === "object");
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
const downloadPaths = [];
function listZipEntries(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert(end >= 0, "ZIP should contain an end-of-central-directory record");
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const names = [];
  for (let index = 0; index < count; index += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50, "ZIP central directory should contain a valid file entry");
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    names.push(buffer.toString("utf8", offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}
page.on("pageerror", error => errors.push(error.message));
try {
  const response = await page.goto(`http://127.0.0.1:${address.port}/editor/index.html`, { waitUntil: "networkidle", timeout: 60_000 });
  assert.equal(response?.status(), 200, "editor index should load");
  await page.waitForFunction(() => {
    const root = document.querySelector("#root");
    return !!root?.firstElementChild && !root.innerText.includes("편집기를 불러오는 중입니다.");
  }, null, { timeout: 30_000 });
  const text = await page.locator("body").innerText();
  assert(text.trim().length > 0, "editor should render visible content");
  assert.deepEqual(errors, [], `editor raised browser errors: ${errors.join("; ")}`);
  assert(text.includes("블록 추가") && text.includes("이미지로 저장"), "detail page editor controls should render");
  const loadedFonts = await page.evaluate(async () => Promise.all([
    "Pretendard Variable", "Bagel Fat One", "Nanum Brush Script", "Black Han Sans", "Hahmlet Variable",
  ].map(async family => [family, (await document.fonts.load(`16px "${family}"`)).length > 0])));
  assert(loadedFonts.every(([, loaded]) => loaded), `all five export fonts should load: ${JSON.stringify(loadedFonts)}`);
  await page.getByRole("button", { name: "블록 추가" }).click();
  const addDialog = page.getByRole("dialog", { name: "블록 추가" });
  await addDialog.waitFor({ state: "visible", timeout: 5_000 });
  assert.equal(await addDialog.getByRole("button", { name: "대표이미지" }).count(), 0, "detail pages should not offer representative image blocks");
  await addDialog.getByRole("button", { name: "유의사항" }).click();
  const sectionTitle = page.getByRole("textbox").nth(1);
  const originalTitle = await sectionTitle.inputValue();
  await sectionTitle.fill("브라우저 검증 섹션");
  assert.equal(await sectionTitle.inputValue(), "브라우저 검증 섹션", "new detail block should accept text edits");
  const undo = page.getByRole("button", { name: "실행 취소 (Ctrl+Z)" });
  const redo = page.getByRole("button", { name: "다시 실행 (Ctrl+Y)" });
  assert(await undo.isEnabled(), "adding a block should enable undo");
  await undo.click();
  assert.equal(await sectionTitle.inputValue(), originalTitle, "undo should restore the previous text");
  assert(await redo.isEnabled(), "undo should enable redo");
  await redo.click();
  assert.equal(await sectionTitle.inputValue(), "브라우저 검증 섹션", "redo should restore the text edit");
  await sectionTitle.fill(originalTitle);
  assert(await undo.isEnabled(), "redo should restore the edit history");
  await page.getByRole("button", { name: "이미지로 저장" }).click();
  const detailExportDialog = page.getByRole("dialog", { name: "이미지로 저장" });
  await detailExportDialog.waitFor({ state: "visible", timeout: 5_000 });
  assert(await detailExportDialog.getByRole("button", { name: "PNG" }).isVisible(), "detail export should offer PNG output");
  assert.equal(await detailExportDialog.getByRole("button", { name: "JPG", exact:true }).getAttribute("aria-pressed"), "true");
  assert.equal(await detailExportDialog.getByRole("button", { name: "한 장으로" }).getAttribute("aria-pressed"), "true");
  const jpgDownload = page.waitForEvent("download", { timeout: 90_000 });
  await detailExportDialog.getByRole("button", { name: "저장", exact: true }).click();
  const jpg = await jpgDownload;
  assert.equal(extname(jpg.suggestedFilename()), ".jpg");
  assert.equal(readFileSync(await jpg.path()).subarray(0,3).toString("hex"), "ffd8ff");
  await detailExportDialog.getByRole("button", { name: "PNG", exact:true }).click();
  await detailExportDialog.getByRole("button", { name: "블록별" }).click();
  const blocksDownloadPromise = page.waitForEvent("download", { timeout: 90_000 });
  await detailExportDialog.getByRole("button", { name: "저장", exact: true }).click();
  const blocksDownload = await blocksDownloadPromise;
  assert.equal(extname(blocksDownload.suggestedFilename()).toLowerCase(), ".zip", "block-by-block detail export should download a ZIP");
  const blocksPath = resolve(tmpdir(), `page-maker-smoke-${Date.now()}-${basename(blocksDownload.suggestedFilename())}`);
  downloadPaths.push(blocksPath);
  await blocksDownload.saveAs(blocksPath);
  const blocksOutput = readFileSync(blocksPath);
  assert.equal(blocksOutput.subarray(0, 2).toString("ascii"), "PK", "block-by-block export should contain a ZIP archive");
  await detailExportDialog.getByRole("button", { name: "닫기" }).click();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 5_000 });
  await page.getByRole("button", { name: /모션 배너/ }).click();
  await page.getByRole("button", { name: "이 섹션을 GIF로 저장" }).click();
  const gifDialog = page.getByRole("dialog", { name: "모션 배너 GIF로 저장" });
  await gifDialog.waitFor({ state: "visible", timeout: 5_000 });
  await gifDialog.getByRole("button", { name: "480px (작은 용량)" }).click();
  const gifDownloadPromise = page.waitForEvent("download", { timeout: 90_000 });
  await gifDialog.getByRole("button", { name: "GIF 저장" }).click();
  const gifDownload = await gifDownloadPromise;
  assert.equal(extname(gifDownload.suggestedFilename()).toLowerCase(), ".gif", "section animation should download as GIF");
  const gifPath = resolve(tmpdir(), `page-maker-smoke-${Date.now()}-${basename(gifDownload.suggestedFilename())}`);
  downloadPaths.push(gifPath);
  await gifDownload.saveAs(gifPath);
  await gifDialog.getByRole("button", { name: "닫기" }).click();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 5_000 });
  const gifOutput = readFileSync(gifPath);
  assert(gifOutput.byteLength > 5_000, "exported GIF should contain animation data");
  assert(["GIF87a", "GIF89a"].includes(gifOutput.subarray(0, 6).toString("ascii")), "export should have a valid GIF signature");
  await page.getByRole("button", { name: "동영상" }).click();
  const videoDialog = page.getByRole("dialog", { name: "동영상 만들기" });
  await videoDialog.waitFor({ state: "visible", timeout: 5_000 });
  await videoDialog.locator("ol input[type=checkbox]").first().check();
  await videoDialog.getByRole("button", { name: "가로 16:9" }).click();
  const videoDownloadPromise = page.waitForEvent("download", { timeout: 90_000 });
  await videoDialog.getByRole("button", { name: "동영상 만들기" }).click();
  const videoDownload = await videoDownloadPromise;
  const videoPath = resolve(tmpdir(), `page-maker-smoke-${Date.now()}-${basename(videoDownload.suggestedFilename())}`);
  downloadPaths.push(videoPath);
  await videoDownload.saveAs(videoPath);
  const videoOutput = readFileSync(videoPath);
  assert.equal(extname(videoDownload.suggestedFilename()).toLowerCase(), ".mp4", "video should download as MP4");
  assert(videoOutput.byteLength > 10_000, "exported MP4 should contain video data");
  assert.equal(videoOutput.subarray(4, 8).toString("ascii"), "ftyp", "export should have an MP4 container signature");
  await videoDialog.getByRole("button", { name: "닫기" }).click();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 5_000 });
  await page.getByRole("button", { name: "내 상세페이지" }).click();
  await page.locator(".new-kind.nk-thumb").getByRole("button", { name: "새로 만들기" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("대표이미지 저장"), null, { timeout: 10_000 });
  const thumbnailText = await page.locator("body").innerText();
  assert(thumbnailText.includes("대표이미지 저장"), "thumbnail document should open its dedicated save flow");
  assert.equal(await page.getByRole("button", { name: "블록 추가" }).count(), 0, "thumbnail editor should not show the detail page block list");
  assert(thumbnailText.includes("OG"), "thumbnail editor should expose OG image settings");
  const thumbnailButtons = (await page.getByRole("button").allTextContents()).map(value => value.trim()).filter(Boolean);
  assert(thumbnailButtons.includes("가로") && thumbnailButtons.includes("세로") && thumbnailButtons.includes("띠배너") && thumbnailButtons.includes("OG"), "representative image aspect settings should be available");
  const portraitData = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 192;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#d7e7ef";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#243b53";
    context.beginPath();
    context.arc(64, 48, 28, 0, Math.PI * 2);
    context.fill();
    context.fillRect(28, 82, 72, 105);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByRole("button", { name: "사진 올리기" }).click();
  await page.locator('input[type="file"]').last().setInputFiles({
    name: "local-test-portrait.png", mimeType: "image/png", buffer: Buffer.from(portraitData, "base64"),
  });
  await page.waitForFunction(() => !document.body.innerText.includes("배경 제거 준비 중"), null, { timeout: 120_000 });
  assert(!(await page.locator("body").innerText()).includes("배경을 지우지 못했습니다"), "MODNet should remove a local portrait background without an error");
  const undoPortrait = page.getByRole("button", { name: "실행 취소 (Ctrl+Z)" });
  await page.waitForFunction(() => document.querySelector('button[aria-label="실행 취소 (Ctrl+Z)"]:enabled') ||
    document.body.innerText.includes("배경을 지우지 못했습니다"), null, { timeout: 120_000 });
  assert(await undoPortrait.isEnabled(), "background removal should be undoable");
  await undoPortrait.click();
  await page.getByRole("button", { name: "둘 다", exact: true }).click();
  const thumbnailSaveButton = page.locator("button").filter({ hasText: "대표이미지 저장" }).last();
  assert.equal(await thumbnailSaveButton.count(), 1, "thumbnail editor should expose its save action in the editor panel");
  assert.equal((await thumbnailSaveButton.innerText()).trim(), "대표이미지 저장", "thumbnail editor should expose its save action in the editor panel");
  await thumbnailSaveButton.click();
  const saveDialogText = await page.locator("body").innerText();
  assert(saveDialogText.includes("저장할 이미지") && saveDialogText.includes("파일 형식"), "representative image save dialog should open");
  const allThumbnailFilesButton = page.getByRole("button", { name: "전부 (9장)" });
  assert.equal(await allThumbnailFilesButton.count(), 1, "saving both lecture types should offer all nine representative image outputs");
  await allThumbnailFilesButton.click();
  const allThumbnailDownloadPromise = page.waitForEvent("download", { timeout: 120_000 });
  await page.getByRole("button", { name: "저장", exact: true }).click();
  const allThumbnailDownload = await allThumbnailDownloadPromise;
  assert.equal(extname(allThumbnailDownload.suggestedFilename()).toLowerCase(), ".zip", "multiple representative images should download as one ZIP");
  const allThumbnailPath = resolve(tmpdir(), `page-maker-smoke-${Date.now()}-${basename(allThumbnailDownload.suggestedFilename())}`);
  downloadPaths.push(allThumbnailPath);
  await allThumbnailDownload.saveAs(allThumbnailPath);
  const allThumbnailNames = listZipEntries(readFileSync(allThumbnailPath));
  assert.equal(allThumbnailNames.length, 9, "representative image ZIP should contain nine generated files");
  assert(allThumbnailNames.some(name => /og/i.test(name)), "representative image ZIP should include the OG image");
  await page.getByRole("dialog", { name: "대표이미지 저장" }).getByRole("button", { name: "닫기" }).click();
  await thumbnailSaveButton.click();
  await page.getByRole("button", { name: "OG 2:1 (1200×600)" }).click();
  const downloadPromise = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: "저장", exact: true }).click();
  const download = await downloadPromise;
  const extension = extname(download.suggestedFilename()).toLowerCase();
  assert([".png", ".jpg", ".jpeg"].includes(extension), `single representative image should download as an image file (${download.suggestedFilename()})`);
  const downloadPath = resolve(tmpdir(), `page-maker-smoke-${Date.now()}-${basename(download.suggestedFilename())}`);
  downloadPaths.push(downloadPath);
  await download.saveAs(downloadPath);
  const output = readFileSync(downloadPath);
  assert(output.byteLength > 10_000, "exported representative image should contain image data");
  if (extension === ".png") assert.equal(output.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "export should have a valid PNG signature");
  await page.waitForTimeout(500);
  await page.getByRole("dialog", { name: "대표이미지 저장" }).getByRole("button", { name: "닫기" }).click();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 5_000 });
  await page.getByRole("button", { name: "내 상세페이지" }).click();
  const libraryDialog = page.getByRole("dialog", { name: "내 상세페이지" });
  await libraryDialog.waitFor({ state: "visible", timeout: 5_000 });
  const libraryText = (await libraryDialog.innerText()).replace(/\s+/g, " ");
  assert(/대표이미지\s*1/.test(libraryText), "created representative image should appear in the local library");
  await libraryDialog.getByRole("button", { name: "닫기" }).click();
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector("#root")?.innerText.includes("편집기를 불러오는 중입니다."), null, { timeout: 60_000 });
  await page.getByRole("button", { name: "내 상세페이지" }).click();
  const reloadedLibrary = page.getByRole("dialog", { name: "내 상세페이지" });
  await reloadedLibrary.waitFor({ state: "visible", timeout: 5_000 });
  assert(/대표이미지\s*1/.test((await reloadedLibrary.innerText()).replace(/\s+/g, " ")), "representative image should remain in IndexedDB after reload");
  console.log(`Static editor rendered in Chrome; detail block ZIP (${blocksOutput.byteLength} bytes), section GIF (${gifOutput.byteLength} bytes), one-section MP4 (${videoOutput.byteLength} bytes), representative image ZIP (${allThumbnailNames.length} files incl. OG), representative OG PNG (${output.byteLength} bytes), and IndexedDB reload passed.`);
  page.setDefaultTimeout(10000);
  const first = {id:"a",number:1,format:"온라인",date:"2027-01-01",time:"20:00",title:"첫 수업",details:"- 안녕하세요\n* 내용\n1. 강의\n· 마지막",different:true};
  const data = {id:"one",revision:1,label:"강의 테스트",name:"강의 테스트",classes:[
    {id:"base",name:"기본반",sessions:[first]},
    {id:"other",name:"심화반",sessions:[{...first,id:"b",different:false},{...first,id:"c",number:2,title:"그룹 상담",format:"그룹컨설팅",date:"2027-02-11"}]}
  ],options:[{id:"p",name:"기본반",list:3290000,sale:2790000}],gifts:[{id:"g",name:"누구나 쉽게 시작하는 영상 편집 자동화 프로그램 이용권",format:"프로그램 이용권",valueWon:20000}]};
  await page.route("**/api/editor/course-information*",route=>route.fulfill({json:route.request().url().includes("?")?data:[{id:data.id,label:data.label}]}));
  await page.goto(`http://127.0.0.1:${address.port}/editor/index.html?courseId=one`);
  const btn = name=>page.getByRole("button",{name,exact:true});
  await page.getByLabel("두 번째 클래스부터 추가·변경 회차만 표시").check();
  await btn("미리보기").click();
  await page.locator(".ci-preview .p-lesson").first().waitFor();
  assert.equal(await page.locator(".ci-preview .p-lesson").count(),2);
  await btn("가져오기").click();
  const stage=page.locator(".stage");
  await stage.getByText("그룹 상담",{exact:true}).first().waitFor();
  assert.equal(await stage.locator(".p-lesson").count(),2);
  assert.equal(await stage.locator(".p-price").count(),1);
  assert.equal(await stage.locator(".p-benefit").count(),1);
  assert.equal(await stage.locator(".p-t-calendar").count(),2);
  assert.equal(await stage.locator(".p-t-promo").count(),1);
  assert.equal(await stage.locator(".p-t-hero").count(),1);
  assert.equal(await stage.locator(".p-price strong").first().evaluate(el=>el.style.fontSize),"142px");
  assert.equal(await stage.locator(".p-price .p-row").first().evaluate(el=>el.style.display),"grid");
  assert.deepEqual(await stage.locator(".p-lesson").first().locator("li").allTextContents(),["안녕하세요","내용","강의","마지막"]);
  assert.equal(await stage.locator(".p-chip.license svg").count(),1);
  assert.equal(await stage.locator(".p-benefit h3 br").count(),1);
  await stage.locator(".p-lesson").last().click();
  await btn("기본반에서 1개 회차 가져오기").click();
  const lessons = stage.locator(".p-lesson");
  assert.equal(await lessons.count(),3);
  assert.match(await lessons.nth(1).innerText(),/첫 수업/);
  assert.match(await lessons.last().innerText(),/그룹 상담/);
  await page.keyboard.press("Control+z");
  assert.equal(await lessons.count(),2);
  await stage.locator(".p-t-calendar").last().click();
  const group = page.getByRole("textbox",{name:"그룹컨설팅 설명",exact:true});
  assert.equal(await group.inputValue(),"그룹컨설팅");
  await btn("기본반 수업 설명 가져오기").click();
  assert.equal(await group.inputValue(),"");
  await page.keyboard.press("Control+z");
  assert.equal(await group.inputValue(),"그룹컨설팅");
  await page.keyboard.press("Control+z");
  await stage.locator(".p-lesson").first().waitFor({state:"detached"});
  await page.keyboard.press("Control+y");
  await stage.locator(".p-lesson").first().waitFor();
  data.revision++;first.title="새 내용";
  await btn("강의 정보 가져오기").click();
  await btn("변경 적용").click();
  await stage.getByText("새 내용",{exact:true}).first().waitFor();
  assert.equal(await stage.locator(".p-lesson").count(),2);
  const headings = stage.locator(".p-t-title").filter({hasText:"강의 커리큘럼"});
  assert.equal(await headings.count(),2);
  assert.equal(await headings.locator(".p-art").count(),2);
  const subtitle = headings.first().locator(".p-small");
  await subtitle.click();
  const smallInput = page.getByRole("textbox",{name:"작은 제목",exact:true});
  assert.equal(await smallInput.evaluate(el=>el.tagName),"TEXTAREA");
  await smallInput.fill("강의 제목");
  await smallInput.press("Enter");
  await smallInput.pressSequentially("2027");
  await smallInput.blur();
  assert.equal(await subtitle.innerText(),"강의 제목\n2027");
  const gap = page.getByRole("slider",{name:/작은 제목과 큰 제목 간격/});
  const titleMargin = () => subtitle.evaluate(el=>getComputedStyle(el.nextElementSibling).marginTop);
  assert.equal(await titleMargin(),"0px");
  await gap.press("End");
  assert.equal(await titleMargin(),"120px");
  await gap.press("Home");
  assert.equal(await titleMargin(),"-20px");
  assert.equal(await headings.last().locator("h2").evaluate(el=>getComputedStyle(el).marginTop),"0px");
  assert.equal(await stage.locator(".p-t-title").first().locator("h2").evaluate(el=>getComputedStyle(el).marginTop),"0px");
  await stage.locator(".p-benefit h3").click();
  await page.getByRole("group",{name:"첫 줄 형광색"}).getByText("노랑").click();
  await btn("두 번째 줄").click();
  await page.getByRole("group",{name:"두 번째 줄 형광색"}).getByText("녹색").click();
  await stage.locator(".p-benefit h3 mark").nth(1).waitFor();
  const shades=await stage.locator(".p-benefit h3 mark").evaluateAll(els=>els.map(el=>el.style.backgroundImage));
  assert.notEqual(shades[0],shades[1]);
  await page.getByRole("slider",{name:/자료형식 칩 둥글기/}).press("Home");
  assert.equal(await stage.locator(".p-chip.license").evaluate(el=>el.style.borderRadius),"0px");
  assert.deepEqual(errors,[]);
  console.log("Course preview, import, undo/redo, and refresh passed");
} finally {
  for (const path of downloadPaths) if (existsSync(path)) unlinkSync(path);
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
