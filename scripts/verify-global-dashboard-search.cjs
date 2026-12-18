/* eslint-disable @typescript-eslint/no-require-imports -- Browser regression harness for the real header search. */
// Run: node scripts/verify-global-dashboard-search.cjs
// Uses the repository's Playwright client and installed Chrome.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright-core");

const courseId = "11111111-1111-4111-8111-111111111111";
const paidRosterPath = "/services/course-operations/students-settlements/" + courseId + "?tab=paid-students";
const privateQueries = ["qa-privacy@example.invalid", "010-0000-0000"];
const privateMarkers = ["qa-privacy", "01000000000"];
const fixtureResult = {
  source_type: "link", source_id: courseId, title: "숏폼대행 · 결제 링크", snippet: "검증 강사 · 2기",
  url: "/services/course-operations/" + courseId + "#course-link-basicPaymentPageLink", score: 1,
};
const groupQueries = ["합성강사 프로필 조회", "합성강사 일정 조회"];
const teacher = { source_type: "teacher", source_id: courseId, title: "합성 강사 프로필", snippet: "강의 2개",
  url: "/services/instructors/" + courseId, score: 99 };
const meeting = { source_type: "schedule", source_id: "22222222-2222-4222-8222-222222222222", title: "합성 강사 미팅",
  snippet: "2026-12-18 · 10:00", url: "/calendar?date=2026-12-18&event=22222222-2222-4222-8222-222222222222", score: 95 };
const excludedQueries = ["근태", "안내 페이지", "안내 문서", "웨비나 문자", "알림톡", "예열 메시지", "계약서", "메시지 템플릿", "업무일지", "비품신청", "입출금 장부", "광고성과"];

async function verifySearchResults(browser, origin, home, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  try {
    await page.goto(origin + (home ? "/home" : "/"));
    const input = page.getByRole("combobox");
    await input.waitFor();
    await page.keyboard.press("Meta+k");
    assert.ok(await input.evaluate(el => document.activeElement === el));
    const panel = page.getByRole("listbox");
    const filters = panel.getByRole("group", { name: "검색 종류" });
    const options = panel.getByRole("option");
    async function searchAction(q, types, action) {
      const [res] = await Promise.all([
        page.waitForResponse(r => r.url() === origin + "/api/search" && r.request().method() === "POST" && r.request().postDataJSON()?.q === q),
        action(),
      ]);
      assert.equal(res.status(), 200);
      assert.deepEqual(res.request().postDataJSON(), types ? { q, types } : { q });
    }
    async function checkOrder(expected) {
      await options.first().filter({hasText:expected[0].title}).waitFor();
      assert.deepEqual(await panel.getByRole("heading").allTextContents(), expected.map(item => item === teacher ? "강사" : "일정"));
      assert.deepEqual(await options.evaluateAll(items => items.map(el => el.getAttribute("href"))), expected.map(item => item.url));
      for (const [index, hit] of expected.entries()) {
        assert.ok((await options.nth(index).innerText()).includes(hit.snippet));
        const rect = await options.nth(index).boundingBox();
        assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width + 1);
      }
    }
    const [profileQuery, scheduleQuery] = groupQueries;
    await searchAction(profileQuery, undefined, () => input.fill(profileQuery));
    await checkOrder([teacher, meeting]);
    await input.press("ArrowDown");
    assert.equal(await options.nth(1).getAttribute("aria-selected"), "true");
    assert.equal(await input.getAttribute("aria-activedescendant"), await options.nth(1).getAttribute("id"));
    await input.press("ArrowUp");
    assert.equal(await options.first().getAttribute("aria-selected"), "true");
    for (const [type, label, hit] of [["schedule", "일정", meeting], ["teacher", "강사", teacher]]) {
      await searchAction(profileQuery, [type], () => filters.getByRole("button", {name:label,exact:true}).click());
      await checkOrder([hit]);
    }
    await searchAction(profileQuery, undefined, () => filters.getByRole("button", {name:"전체",exact:true}).click());
    await checkOrder([teacher,meeting]);
    await searchAction(scheduleQuery, undefined, () => input.fill(scheduleQuery));
    await checkOrder([meeting,teacher]);
    for (const query of excludedQueries) {
      await searchAction(query, undefined, () => input.fill(query));
      await panel.getByText("일치하는 자료가 없습니다.", {exact:true}).waitFor();
      assert.equal(await options.count(), 0, query);
    }
    await searchAction("공통문구", undefined, () => input.fill("공통문구"));
    const phrase = options.filter({hasText:"공통문구 제작"});
    await phrase.waitFor();
    assert.equal(await phrase.getAttribute("href"), "/services/tools/links/phrases");
    for (const label of ["비품 신청", "업무일지", "메시지 템플릿", "입출금 장부", "광고성과"]) {
      assert.equal(await filters.getByRole("button", {name:label,exact:true}).count(), 0);
    }
    await searchAction("검증 강사", undefined, () => input.fill("검증 강사"));
    await panel.getByRole("option", {name: "상단 검색 검증 강의 이동 메뉴 열기"}).click();
    assert.equal(await page.getByRole("menuitem", {name:"광고성과관리",exact:true}).count(), 0);
    await page.getByRole("menuitem", {name: "강의준비", exact: true}).focus();
    await page.keyboard.press("ArrowRight");
    await page.getByRole("menuitem", {name: "강사정보 받기", exact: true}).waitFor();
    for (const label of ["단톡방정보 생성", "웨비나 문자/알림 톡 준비"]) {
      assert.equal(await page.getByRole("menuitem", {name:label,exact:true}).count(), 0);
    }
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await searchAction(scheduleQuery, undefined, () => input.fill(scheduleQuery));
    await checkOrder([meeting,teacher]);
    await Promise.all([page.waitForURL(origin + meeting.url), input.press("Enter")]);
  } finally {
    await page.close();
  }
}

async function verifyPrivateQueries(browser, origin, home) {
  const page = await browser.newPage();
  const requests = [];
  const hasMarker = (value) => privateMarkers.some(marker => value.toLowerCase().replaceAll("-", "").includes(marker.replaceAll("-", "")));
  page.on("request", request => requests.push(request));
  try {
    await page.goto(origin + (home ? "/home" : "/"));
    const input = home
      ? page.getByRole("region", { name: "메뉴 및 강사 검색" }).getByRole("combobox")
      : page.getByRole("combobox");
    if (home) {
      await input.waitFor();
      assert.equal(await page.getByRole("combobox").count(), 1);
      await page.keyboard.press("Control+k");
      assert.equal(await input.evaluate(node => node === document.activeElement), true);
      await page.keyboard.type("qa-home");
      assert.equal(await input.inputValue(), "qa-home");
      await page.keyboard.press("Escape");
      assert.equal(await input.inputValue(), "");
    }
    for (const keyword of privateQueries) {
      const responsePromise = page.waitForResponse(response => {
        const request = response.request();
        return new URL(request.url()).pathname === "/api/search" && request.method() === "POST" &&
          request.postDataJSON()?.q === keyword;
      }, { timeout: 5000 });
      await input.fill(keyword);
      const response = await responsePromise;
      assert.equal(response.status(), 200);
      await page.getByRole("option", { name: /숏폼대행 · 결제 링크/ }).waitFor();
    }
    await input.fill("");
    for (const request of requests) {
      assert.equal(hasMarker(decodeURIComponent(request.url())), false, "Search term leaked to a request URL");
      const body = request.postData() || "";
      if (hasMarker(body)) {
        assert.equal(request.url(), origin + "/api/search");
        assert.equal(request.method(), "POST");
      }
    }
    assert.equal(hasMarker(page.url()), false, "Search term leaked to the address bar");
    const stored = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    assert.equal(hasMarker(stored), false, "Search term persisted after clearing the input");
    // Hold the earlier response until the newer result has already appeared.
    let releaseEarly;
    const held = new Promise(resolve => { releaseEarly = resolve; });
    const older = "qa-older", newer = "qa-newer";
    await page.route("**/api/search", async route => {
      if (route.request().method() !== "POST") return route.fallback();
      const { q } = route.request().postDataJSON();
      if (q === older) await held;
      await route.fulfill({ json: { results: [{ ...fixtureResult, title: q }] } });
    });
    try {
      await Promise.all([
        page.waitForRequest(req => req.url() === origin + "/api/search" && req.method() === "POST" && req.postDataJSON()?.q === older, { timeout: 5000 }),
        input.fill(older),
      ]);
      await input.fill(newer);
      const latestResult = page.getByRole("option", { name: new RegExp(newer) });
      await latestResult.waitFor();
      releaseEarly();
      await page.waitForLoadState("networkidle");
      assert.equal(await latestResult.count(), 1);
      assert.equal(await page.getByRole("option", { name: new RegExp(older) }).count(), 0);
    } finally {
      releaseEarly();
    }
  } finally {
    await page.close();
  }
}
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
        import { DashboardMenuSearch } from "./src/components/dashboard/dashboard-menu-search";
        const root = createRoot(document.getElementById("root"));
        const home = location.pathname === "/home";
        window.setFixtureUser = email => root.render(home ? <DashboardMenuSearch courses={[]} customKeywords={{}} /> :
          <AppShell email={email} userName="검증" isSuperAdmin={false}>업무 화면</AppShell>);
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
      if (req.url === "/api/search" && req.method === "GET") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify(bootstrap));
        return;
      }
      if (req.url === "/api/search" && req.method === "POST") {
        let body = "";
        req.setEncoding("utf8");
        req.on("data", chunk => { body += chunk; });
        req.on("end", () => {
          const { q, types } = JSON.parse(body);
          let results = [];
          const degraded = q === "의미 검색 장애 표본";
          if (q === groupQueries[0]) results = [teacher, meeting];
          if (q === groupQueries[1]) results = [{...meeting, score:105}, teacher];
          if (privateQueries.includes(q) || q === "숏폼대행 2기 결제 링크") results = [fixtureResult];
          if (degraded) results = [{ ...fixtureResult, title: "장애 중 키워드로 찾은 강의 링크" }];
          if (q === "검증 강사" || q === "환불 많은 강의") {
            const ranking = q === "환불 많은 강의";
            results = [{ source_type: "course", source_id: courseId, title: bootstrap.courses[0].name, score: 1,
              snippet: ranking ? "환불자 5명" : "검증 강사 · 3기",
              url: ranking ? paidRosterPath : "/services/course-operations/" + courseId }];
          }
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ results: results.filter(hit => !types || types.includes(hit.source_type)), ...(degraded && { degraded: true }) }));
        });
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

    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const home of [false, true]) await verifyPrivateQueries(browser, origin, home);
    console.log("PASS: header and home send private terms only in POST /api/search bodies.");

    for (const width of [1280, 390]) {
      for (const home of [false, true]) await verifySearchResults(browser, origin, home, width);
      console.log(`PASS: home and header ranking, filters, exclusions and keyboard navigation at ${width}px.`);
      console.log(`Checking ${width}px viewport...`);
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      const requests = { search: 0, links: 0 };
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        const pathname = new URL(request.url()).pathname;
        if (pathname === "/api/search" && request.method() === "GET") requests.search++;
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
        await page.route("**/api/search", route => {
          assert.equal(route.request().method(), "GET");
          return route.fulfill({ status: 503 });
        }, { times: 1 });
        await input.focus();
        await page.getByRole("button", { name: "다시 시도" }).click();
        // Keep the pointer off the result list while testing the keyboard's active option.
        await page.mouse.move(0, 0);
      } else {
        await page.keyboard.press("Control+k");
        assert.equal(await input.evaluate(node => document.activeElement === node), true);
        assert.equal(await input.getAttribute("aria-expanded"), "true");
      }
      await input.fill("의미 검색 장애 표본");
      const fallback = page.getByRole("option", { name: /장애 중 키워드로 찾은 강의 링크/ });
      const delayNotice = page.getByRole("status").filter({hasText:"의미 검색 연결이 지연되어 키워드 검색 결과를 표시합니다."});
      await fallback.waitFor();
      assert.equal(await delayNotice.isVisible(), true);
      assert.equal(await fallback.getAttribute("href"), fixtureResult.url);
      await input.fill("숏폼대행 2기 결제 링크");
      const payment = page.getByRole("option", { name: /숏폼대행 · 결제 링크/ });
      await payment.waitFor();
      assert.equal(await delayNotice.count(), 0);
      assert.equal(await fallback.count(), 0);
      assert.equal(await payment.getAttribute("aria-selected"), "true");
      assert.equal(await payment.getAttribute("href"), "/services/course-operations/" + courseId + "#course-link-basicPaymentPageLink");
      const filterGroup = page.getByRole("group", { name: "검색 종류" });
      await Promise.all([
        page.waitForRequest(req => req.url() === origin + "/api/search" && req.method() === "POST" && req.postDataJSON()?.types?.[0] === "link"),
        filterGroup.getByRole("button", { name: "링크", exact: true }).click(),
      ]);
      await payment.waitFor();
      await filterGroup.getByRole("button", { name: "전체", exact: true }).click();
      await page.mouse.move(0, 0);
      await input.fill("검증 강사");
      console.log(`Search result rendered at ${width}px.`);
      const trigger = page.getByRole("option", { name: "상단 검색 검증 강의 이동 메뉴 열기" });
      await trigger.waitFor();
      await input.press("Escape");
      await input.press("ArrowDown");
      await trigger.waitFor();
      assert.deepEqual(requests, { search: width === 390 ? 2 : 1, links: 0 });
      assert.equal(await trigger.count(), 1);
      await trigger.click();

      await page.getByRole("menuitem", { name: "오가닉" }).focus();
      await page.keyboard.press("ArrowRight");
      const destination = page.getByRole("menuitem", { name: "인스타", exact: true });
      await destination.waitFor();
      console.log(`Destination menu opened at ${width}px.`);
      assert.equal(await page.locator('[role="option"][data-state="open"]').count(), 1);
      assert.equal(await destination.getAttribute("href"), `/services/instagram-management/${courseId}`);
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
      const refetched = page.waitForResponse(response => response.url() === origin + "/api/search" && response.request().method() === "GET");
      await input.focus();
      await refetched;
      assert.equal(requests.search, width === 390 ? 3 : 2);
      // Start the direct-navigation check with the mobile navigation drawer closed.
      await page.goto(origin);
      await input.fill("환불 많은 강의");
      const refundOption = page.getByRole("option", {name:/상단 검색 검증 강의.*환불자 5명/});
      await refundOption.waitFor();
      assert.equal(await refundOption.getByText("환불자 5명", {exact:true}).isVisible(),true);
      assert.equal(await refundOption.getAttribute("href"),paidRosterPath);
      await Promise.all([page.waitForURL(origin + paidRosterPath),refundOption.click()]);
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
