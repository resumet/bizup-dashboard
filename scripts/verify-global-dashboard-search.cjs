/* eslint-disable @typescript-eslint/no-require-imports -- Browser regression harness for the real header search. */
// Run: node scripts/verify-global-dashboard-search.cjs
// Requires Playwright. Set PLAYWRIGHT_PACKAGE_PATH when using an external installation.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright");

const courseId = "11111111-1111-4111-8111-111111111111";
const bootstrap = {
  courses: [{
    id: courseId,
    name: "상단 검색 검증 강의",
    instructor: "검증 강사",
    cohort: "3기",
    webinarDate: "2026.11.30",
    status: "ongoing",
  }],
  customKeywords: {},
};

(async () => {
  let browser;
  let server;
  const output = path.resolve("tmp/global-dashboard-search");
  await fs.mkdir(output, { recursive: true });

  console.log("Bundling the real header search and quick actions...");
  const bundle = await esbuild.build({
    stdin: {
      contents: `import React from "react";
        import { createRoot } from "react-dom/client";
        import { AppShell } from "./src/components/layout/app-shell";
        const root = createRoot(document.getElementById("root"));
        window.setFixtureUser = email => root.render(<AppShell email={email} userName="검증" isSuperAdmin={false}>업무 화면</AppShell>);
        window.setFixtureUser("staff@example.com");`,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    plugins: [{
      name: "next-client-test-adapter",
      setup(build) {
        build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "navigation", namespace: "test-adapter" }));
        build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "test-adapter" }));
        build.onLoad({ filter: /.*/, namespace: "test-adapter" }, (args) => ({
          loader: "jsx",
          resolveDir: process.cwd(),
          contents: args.path === "navigation"
            ? `export const usePathname = () => "/services/course-operations";
               export const useRouter = () => ({ push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} });
               export const useSearchParams = () => new URLSearchParams();`
            : `import React from "react";
               export default React.forwardRef(function Link({ href, children, ...props }, ref) {
                 return <a ref={ref} href={typeof href === "string" ? href : "#"} {...props}>{children}</a>;
               });`,
        }));
      },
    }],
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    bundle: true,
    write: false,
    platform: "browser",
    format: "esm",
    jsx: "automatic",
  });
  const css = await postcss([tailwind()]).process(await fs.readFile("src/app/globals.css", "utf8"), {
    from: path.resolve("src/app/globals.css"),
  });
  console.log("Launching the browser fixture...");

  try {
    server = http.createServer((req, res) => {
      res.setHeader("Cache-Control", "no-store");
      if (req.url === "/fixture.js") {
        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        res.end(bundle.outputFiles[0].text);
        return;
      }
      if (req.url === "/api/common-links") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ links: [{ label: "검증 링크", url: "https://example.com" }] }));
        return;
      }
      if (req.url === "/api/dashboard/global-search") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify(bootstrap));
        return;
      }
      if (req.url?.startsWith("/api/shared-calendar/search")) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ results: [] }));
        return;
      }
      if (req.url?.startsWith("/api/dashboard/information-search?")) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ results: [{ title: "숏폼대행 · 결제 링크", detail: "검증 강사 · 2기",
          href: "/services/course-operations/" + courseId + "#course-links", url: "https://example.com/pay" }] }));
        return;
      }
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${css.css}</style></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>`);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_EXECUTABLE_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    });
    console.log("Browser launched.");

    for (const width of [1280, 390]) {
      console.log(`Checking ${width}px viewport...`);
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      const requests = { search: 0, links: 0 };
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        const pathname = new URL(request.url()).pathname;
        if (pathname === "/api/dashboard/global-search") requests.search++;
        if (pathname === "/api/common-links") requests.links++;
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      console.log(`Fixture loaded at ${width}px.`);

      const teamSchedule = page.getByRole("link", { name: "팀일정", exact: true });
      const coursePlanner = page.getByRole("link", { name: "강의일정 플래너", exact: true });
      assert.equal(await teamSchedule.getAttribute("href"), "/calendar");
      assert.equal(await coursePlanner.getAttribute("href"), "/services/course-schedule-planner");

      const input = page.getByRole("combobox", { name: "메뉴 또는 강사 검색" });
      assert.equal(await page.locator('input[role="combobox"]').count(), 1);
      assert.deepEqual(requests, { search: 0, links: 0 });
      if (width === 390) {
        await page.route("**/api/dashboard/global-search", route => route.fulfill({ status: 503 }), { times: 1 });
        await input.focus();
        await page.getByRole("button", { name: "다시 시도" }).click();
      }
      await input.fill("숏폼대행 2기 결제 링크");
      const payment = page.getByRole("option", { name: /숏폼대행 · 결제 링크/ });
      await payment.waitFor();
      assert.equal(await payment.getAttribute("aria-selected"), "true");
      assert.equal(await page.getByRole("link", { name: "https://example.com/pay" }).getAttribute("href"), "https://example.com/pay");
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.getByRole("button", { name: "복사", exact: true }).click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "https://example.com/pay");
      await input.fill("검증 강사");
      console.log(`Search result rendered at ${width}px.`);
      const trigger = page.getByRole("option", { name: "상단 검색 검증 강의 이동 메뉴 열기" });
      await trigger.waitFor();
      await input.press("Escape");
      await input.press("ArrowDown");
      await trigger.waitFor();
      assert.deepEqual(requests, { search: width === 390 ? 2 : 1, links: 0 });
      await trigger.click();

      await page.getByRole("menuitem", { name: "오가닉" }).focus();
      await page.keyboard.press("ArrowRight");
      const destination = page.getByRole("menuitem", { name: "인스타", exact: true });
      await destination.waitFor();
      console.log(`Destination menu opened at ${width}px.`);
      assert.equal(await page.locator('[role="option"][data-state="open"]').count(), 1);
      assert.equal(await destination.getAttribute("href"), `/services/instagram-management/${courseId}`);
      assert.equal(await page.getByText("강사·강의 추천", { exact: true }).count(), 1);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `header-search-${width}.png`), fullPage: true });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      if (width === 390) {
        await page.getByRole("button", { name: "전체 메뉴 열기" }).click();
        assert.equal(requests.links, 0);
        await page.route("**/api/common-links", route => route.fulfill({ status: 503 }), { times: 1 });
      }
      const links = page.getByRole("button", { name: "공통 링크", exact: true });
      await links.click();
      if (width === 390) await page.getByRole("menuitem", { name: "다시 시도" }).click();
      await page.getByRole("menuitem", { name: "검증 링크" }).waitFor();
      await page.keyboard.press("Escape");
      await links.click();
      await page.getByRole("menuitem", { name: "검증 링크" }).waitFor();
      assert.deepEqual(requests, { search: width === 390 ? 2 : 1, links: width === 390 ? 2 : 1 });
      await page.keyboard.press("Escape");
      await page.evaluate(() => window.setFixtureUser("other@example.com"));
      await page.waitForFunction(() => document.querySelector('input[role="combobox"]')?.value === "");
      const refetched = page.waitForResponse(response => response.url().endsWith("/api/dashboard/global-search"));
      await input.focus();
      await refetched;
      assert.equal(requests.search, width === 390 ? 3 : 2);
      assert.deepEqual(errors, []);
      await page.close();
    }

    console.log("PASS: one responsive search, idle requests, first use, cached reopen, retries, and account isolation on desktop and mobile.");
  } finally {
    await browser?.close();
    if (server?.listening) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
