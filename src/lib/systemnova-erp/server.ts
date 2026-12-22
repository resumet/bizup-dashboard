import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { readSheet } from "read-excel-file/node";

const ERP = "https://erp.systemnova.co.kr";
const LIST = "/purchase-order/platform";
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_ROWS = 10_000;

export class ErpOrderError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export type ErpOrderQuery = {
  instructorName: string;
  instructorNickname?: string | null;
  startDate: string;
  endDate: string;
};

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function teacherKey(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("ko-KR");
}

export function matchErpInstructor(labels: string[], query: Pick<ErpOrderQuery, "instructorName" | "instructorNickname">) {
  for (const name of [query.instructorName, query.instructorNickname]) {
    const key = teacherKey(name || "");
    if (!key || key === "전체") continue;
    const indices = labels.flatMap((label, index) => teacherKey(label) === key ? [index] : []);
    if (indices.length > 1) throw new ErpOrderError("ERP에 이름이 같은 강사가 여러 명입니다. 엑셀로 가져와 주세요.", 422);
    if (indices.length) return indices[0];
  }
  throw new ErpOrderError("ERP 강사 목록에서 이 강의의 강사명이나 닉네임을 찾지 못했습니다.", 422);
}

function orderUrl({ startDate, endDate }: ErpOrderQuery, teacherId?: string) {
  const url = new URL(LIST, ERP);
  url.searchParams.set("startDate", startDate);
  url.searchParams.set("endDate", endDate);
  if (teacherId) url.searchParams.set("teacherId", teacherId);
  url.searchParams.set("page", "1");
  return url;
}

function selectedTeacherId(url: URL, query: ErpOrderQuery) {
  if (url.origin !== ERP || url.pathname !== LIST || url.searchParams.get("startDate") !== query.startDate ||
      url.searchParams.get("endDate") !== query.endDate || url.searchParams.getAll("teacherId").length !== 1) return null;
  const id = url.searchParams.get("teacherId") || "";
  return /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/iu.test(id) ? id : null;
}

// A browser process must not inherit database keys, deployment tokens or the ERP password.
function browserEnv() {
  const env: Record<string, string> = {};
  for (const key of ["PATH", "HOME", "TMPDIR", "TEMP", "TMP", "SystemRoot", "WINDIR", "USERPROFILE",
    "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "FONTCONFIG_PATH", "LD_LIBRARY_PATH", "LANG"]) {
    if (process.env[key]) env[key] = process.env[key]!;
  }
  return env;
}

let executable: Promise<string> | undefined;
async function launchBrowser() {
  const bin = join(process.cwd(), "node_modules", "@sparticuz", "chromium", "bin");
  let stage = "playwright-import";
  try {
    const { chromium } = await import("playwright-core");
    if (process.platform !== "linux") {
      stage = "local-launch";
      return await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", env: browserEnv(), timeout: 20_000 });
    }
    stage = "chromium-import";
    const { default: packaged } = await import("@sparticuz/chromium");
    packaged.setGraphicsMode = false;
    stage = "chromium-extract";
    executable ??= packaged.executablePath(bin).catch(error => { executable = undefined; throw error; });
    const executablePath = await executable;
    stage = "linux-launch";
    return await chromium.launch({
      executablePath,
      args: ["--disable-gpu", "--no-zygote", "--disable-dev-shm-usage"],
      env: browserEnv(),
      timeout: 20_000,
    });
  } catch (error) {
    // Chromium starts before any ERP credentials are used. Log only diagnostic categories.
    const code = (error as NodeJS.ErrnoException | null)?.code ?? "";
    const message = error instanceof Error ? error.message : "";
    console.error("ERP browser startup failed", {
      stage, arch: process.arch, platform: process.platform,
      code: ["MODULE_NOT_FOUND", "ERR_MODULE_NOT_FOUND", "ENOENT", "EACCES", "ENOEXEC", "ENOMEM", "ENOSPC", "ETXTBSY"].includes(code) ? code : null,
      asset: ["browsers.json", "chromium.br", "al2023.tar.br", "fonts.tar.br", "swiftshader.tar.br"].find(name => message.includes(name)) ?? null,
      sharedLibrary: /error while loading shared libraries: (lib[A-Za-z0-9_+-]{1,45}\.so(?:\.\d+){0,4}):/u.exec(message)?.[1] ?? null,
      hasArchive: existsSync(join(bin, "chromium.br")),
      hasRuntimeLibraries: existsSync(join(bin, "al2023.tar.br")),
      lambdaLibraryPath: process.env.LD_LIBRARY_PATH?.includes("/al2023/lib") ?? false,
    });
    throw error;
  }
}

function instructorButton(page: Page) {
  return page.locator("main label").filter({ hasText: /^강사$/u })
    .locator("xpath=../following-sibling::*[1]//button");
}

async function waitForErpControls(page: Page) {
  // The ERP renders buttons before their client-side event handlers attach.
  // Bound the wait in case background requests keep the page busy.
  await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
}

async function selectInstructor(page: Page, query: ErpOrderQuery) {
  await page.goto(orderUrl(query).href, { waitUntil: "domcontentloaded" });
  if (new URL(page.url()).pathname === "/login") {
    throw new ErpOrderError("ERP 로그인에 실패했습니다. ERP 계정이나 추가 인증 설정을 확인해 주세요.");
  }
  const button = instructorButton(page);
  await waitForErpControls(page);
  await button.click();
  const dialog = page.getByRole("dialog");
  try {
    await dialog.waitFor({ timeout: 3_000 });
  } catch {
    if (!await dialog.isVisible()) await button.click();
  }
  const options = dialog.locator("div.cursor-pointer span.truncate");
  await options.first().waitFor();
  const labels = await options.allTextContents();
  const index = matchErpInstructor(labels, query);
  const name = labels[index].trim();
  await Promise.all([
    page.waitForURL(url => Boolean(selectedTeacherId(url, query))),
    options.nth(index).click(),
  ]);
  const teacherId = selectedTeacherId(new URL(page.url()), query);
  if (!teacherId) throw new ErpOrderError("ERP 조회 조건을 확인하지 못했습니다.");

  // Start from a fresh, server-rendered filtered list, even when its total equals the previous one.
  await page.goto(orderUrl(query, teacherId).href, { waitUntil: "domcontentloaded" });
  await waitForErpControls(page);
  await button.waitFor();
  if (selectedTeacherId(new URL(page.url()), query) !== teacherId || teacherKey(await button.innerText()) !== teacherKey(name)) {
    throw new ErpOrderError("ERP 강사 필터를 확인하지 못했습니다. 다시 조회해 주세요.");
  }
  return name;
}

export function verifyErpRowCount(matrix: unknown[][], expected: number) {
  const header = matrix.findIndex(row => row.some(cell => String(cell ?? "").replace(/\s/gu, "") === "주문항목명"));
  const count = matrix.slice(header + 1).filter(row => row.some(cell => cell !== null && cell !== undefined && cell !== "")).length;
  if (header < 0 || count !== expected) {
    throw new ErpOrderError("ERP 목록과 엑셀의 건수가 일치하지 않습니다. 다시 조회해 주세요.");
  }
}

async function downloadWorkbook(page: Page, query: ErpOrderQuery, instructorName: string) {
  const countPattern = /^총\s*([\d,]+)개\s*중\s*[\d,]+\s*-\s*[\d,]+개\s*표시$/u;
  const totalText = await page.locator("main").getByText(countPattern).innerText();
  const match = totalText.trim().match(countPattern);
  if (!match) throw new ErpOrderError("ERP 주문 건수를 확인하지 못했습니다.");
  const sourceRowCount = Number(match[1].replaceAll(",", ""));
  if (!sourceRowCount) return { file: null, instructorName, sourceRowCount };
  if (sourceRowCount > MAX_ROWS) throw new ErpOrderError("ERP 주문이 10,000건을 초과합니다. 조회 기간을 줄여 주세요.", 422);

  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 35_000 }),
    page.getByRole("button", { name: "엑셀 다운로드", exact: true }).click(),
  ]);
  try {
    const stream = await download.createReadStream();
    if (!stream || !/\.xlsx$/iu.test(download.suggestedFilename())) throw new ErpOrderError("ERP 엑셀을 내려받지 못했습니다.");
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of stream) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > MAX_BYTES) throw new ErpOrderError("ERP 엑셀이 4MB를 초과합니다. 조회 기간을 줄여 주세요.", 422);
      chunks.push(bytes);
    }
    const bytes = Buffer.concat(chunks);
    verifyErpRowCount(await readSheet(bytes, 1) as unknown[][], sourceRowCount);
    const file = new File([new Uint8Array(bytes)], `ERP_${query.startDate}_${query.endDate}.xlsx`, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    return { file, instructorName, sourceRowCount };
  } finally {
    await download.delete().catch(() => {});
  }
}

export async function fetchErpOrderWorkbook(query: ErpOrderQuery) {
  if (!validDate(query.startDate) || !validDate(query.endDate) || query.startDate > query.endDate) {
    throw new ErpOrderError("ERP 조회 시작일과 종료일을 확인해 주세요.", 400);
  }
  if (!query.instructorName?.trim() && !query.instructorNickname?.trim()) {
    throw new ErpOrderError("강의에 강사명을 입력해 주세요.", 422);
  }
  const email = process.env.SYSTEMNOVA_ERP_EMAIL?.trim();
  const password = process.env.SYSTEMNOVA_ERP_PASSWORD;
  if (!email || !password) throw new ErpOrderError("서버에 ERP 로그인 계정이 설정되지 않았습니다.", 503);
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stageError = "서버에서 ERP 조회 브라우저를 시작하지 못했습니다.";
  try {
    browser = await launchBrowser();
    timer = setTimeout(() => { void browser?.close().catch(() => {}); }, 75_000);
    stageError = "ERP 로그인 화면을 열지 못했습니다. 잠시 후 다시 조회해 주세요.";
    context = await browser.newContext({ serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
    await context.route("**/*", route => new URL(route.request().url()).origin === ERP ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(ERP + "/login", { waitUntil: "domcontentloaded" });
    if (new URL(page.url()).origin !== ERP) throw new ErpOrderError("ERP 로그인 주소를 확인하지 못했습니다.");
    await waitForErpControls(page);
    await page.locator("form input[type=email]").fill(email);
    await page.locator("form input[type=password]").fill(password);
    try {
      const loginButton = page.getByRole("button", { name: "로그인", exact: true });
      // The submit button can still be enabled before the server action starts.
      // Wait for its response, then check the session in a fresh tab so the
      // login page's own client-side redirect cannot cancel the order query.
      const [response] = await Promise.all([
        page.waitForResponse(res => res.request().method() === "POST" &&
          new URL(res.url()).origin === ERP && new URL(res.url()).pathname === "/login"),
        loginButton.click(),
      ]);
      if (response.status() >= 400) throw new Error("login-response");
      await response.finished();
    } catch {
      throw new ErpOrderError("ERP 로그인에 실패했습니다. ERP 계정이나 추가 인증 설정을 확인해 주세요.");
    }
    stageError = "ERP에서 강사 필터를 적용하지 못했습니다. 잠시 후 다시 조회해 주세요.";
    const orders = await context.newPage();
    orders.setDefaultTimeout(15_000);
    const instructorName = await selectInstructor(orders, query);
    stageError = "ERP 주문 건수 또는 엑셀 다운로드를 확인하지 못했습니다. 다시 조회해 주세요.";
    return await downloadWorkbook(orders, query, instructorName);
  } catch (error) {
    if (error instanceof ErpOrderError) throw error;
    // Playwright diagnostics may contain filled values and page contents.
    throw new ErpOrderError(stageError);
  } finally {
    clearTimeout(timer);
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}
