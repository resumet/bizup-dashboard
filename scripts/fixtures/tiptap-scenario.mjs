import assert from "node:assert/strict";

export async function verifyTiptap({ page, context }, appOrigin) {
  assert.equal(new URL(appOrigin).hostname, "127.0.0.1");
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => console.log("PAGE", e.message.slice(0, 190)));
  page.on("dialog", (d) => d.accept());
  const start = Date.now();
  const edit = page.locator(".tt-prose"),
    title = page.getByLabel("문서 제목"),
    btn = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(appOrigin + "/services/tools/tiptap");
  await edit.waitFor();
  console.log("Loaded", Date.now() - start);
  await title.fill("구매대행 실습");
  await edit.click();
  await page.keyboard.insertText("무료 강의");
  await page.keyboard.press("Control+a");
  await page.getByLabel("글자 크기").selectOption("24px");
  await page.getByLabel("행간").selectOption("1.8");
  await btn("굵게").click();
  await btn("링크").click();
  await page.keyboard.press("Escape");
  assert.match(await edit.innerHTML(), /24px/);
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await btn("콜아웃").click();
  await page.keyboard.insertText("실전 준비");
  await page.getByLabel("콜아웃 아이콘").selectOption("✅");
  await btn("버튼 링크").click();
  await page.getByLabel("웹 주소").fill("example.org");
  await btn("적용").click();
  await btn("미리보기").click();
  await page.locator("article").getByText("자세히 보기").waitFor();
  await btn("편집").click();
  await btn("저장").click();
  await page.getByText("저장됨", { exact: true }).waitFor();
  await page.reload();
  await edit.waitFor();
  assert.equal(await title.inputValue(), "구매대행 실습");
  await edit.locator("aside").waitFor();
  console.log("formats/preview/reopen OK");
  await btn("새 문서").click();
  await title.fill("붙여넣기");
  await edit.click();
  await edit.evaluate((el) => {
    const d = new DataTransfer();
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#e0ecff";
    ctx.fillRect(0, 0, 320, 180);
    const uri = canvas.toDataURL();
    d.setData(
      "text/html",
      '<p>처음</p><aside>💡 준비하기</aside><p><a href="javascript:alert(1)">링크</a></p><table><tbody><tr><th>제목</th><th>일자</th></tr><tr><td>가</td><td>나</td></tr></tbody></table><img src="' +
        uri +
        '" onerror="alert(1)"><p>끝</p>',
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: d,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await edit.locator("table").waitFor();
  assert.doesNotMatch(await edit.innerHTML(), /javascript:|onerror/i);
  await edit.locator("img").click();
  await btn("사진 편집").click();
  const canvas = page.locator(".tt-photo canvas");
  await canvas.waitFor();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 12, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 98, box.y + 100, { steps: 4 });
  await page.mouse.up();
  await btn("적용").click();
  await page.waitForTimeout(300);
  await page.keyboard.press("Control+s");
  await page.getByText("저장됨", { exact: true }).waitFor();
  await page.reload();
  await edit.locator("img").waitFor();
  await page.waitForFunction(
    () => document.querySelector(".tt-prose img")?.naturalWidth === 320,
  );

  console.log("photo, table, paste, saved image OK");
  await page.setViewportSize({ width: 360, height: 740 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  await btn("미리보기").click();
  await page.locator("article img").waitFor();
  await btn("편집").click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await btn("예시 불러오기").click();
  await edit.getByText("무료 특강 준비하기").waitFor();
  await btn("새 문서").click();
  await title.fill("입력 측정");
  await edit.click();
  await edit.evaluate((el) => {
    const d = new DataTransfer();
    d.setData(
      "text/plain",
      Array.from({ length: 500 }, (_, i) => "테스트 문단 " + i).join("\n"),
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: d,
      }),
    );
  });
  await page.keyboard.press("Control+End");
  const ms = [];
  for (let i = 0; i < 200; i++) {
    const before = performance.now();
    await page.keyboard.insertText("한");
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => r(0))),
    );
    ms.push(performance.now() - before);
  }
  console.log(
    "blocks",
    await edit.locator("p").count(),
    "200 keys p95",
    ms.sort((a, b) => a - b)[189],
  );
  await page.keyboard.press("Control+s");
  await page.getByText("저장됨", { exact: true }).waitFor();

  const warm = Date.now();
  await page.reload();
  await edit.waitFor();
  assert.equal(await edit.locator("p").count(), 500);
  assert.equal(((await edit.innerText()).match(/한/g) || []).length, 200);
  console.log("warm open ms (500 blocks)", Date.now() - warm);
  await btn("새 문서").click();
  await title.fill("테스트");
  await edit.click();
  await page.keyboard.insertText("가");
  await page.keyboard.press("Tab");
  await page.keyboard.insertText("나");
  assert.match(await edit.textContent(), /가   나/);
  await btn("표 삽입").click();
  assert.equal(await edit.locator("table tr").count(), 3);
  await btn("아래 행 추가").click();
  assert.equal(await edit.locator("table tr").count(), 4);
  await btn("실행 취소").click();
  assert.equal(await edit.locator("table tr").count(), 3);
  await btn("다시 실행").click();
  assert.equal(await edit.locator("table tr").count(), 4);
  console.log("tab/table/undo/redo OK");
  const cdp = await context.newCDPSession(page);
  const mem = [];
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    window.urls = new Set();
    URL.createObjectURL = (f) => {
      const u = create(f);
      window.urls.add(u);
      return u;
    };
    URL.revokeObjectURL = (u) => {
      window.urls.delete(u);
      revoke(u);
    };
  });
  for (let round = 0; round < 10; round++) {
    await btn("새 문서").click();
    await edit.click();
    await edit.evaluate((el) => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const raw = atob(canvas.toDataURL().split(",")[1]);
      const data = new DataTransfer();
      for (let i = 0; i < 20; i++)
        data.items.add(
          new File(
            [Uint8Array.from(raw, (c) => c.charCodeAt(0))],
            "a" + i + ".png",
            { type: "image/png" },
          ),
        );
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: data,
        }),
      );
    });
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll(".tt-prose img")].filter(
          (e) => e.naturalWidth === 64,
        ).length === 20,
    );
    await btn("새 문서").click();
    await page.waitForFunction(() => window.urls.size === 0);
    await cdp.send("HeapProfiler.collectGarbage");
    mem.push(
      Math.round(
        ((await cdp.send("Runtime.getHeapUsage")).usedSize / 1048576) * 10,
      ) / 10,
    );
  }
  console.log("image cleanup: 200/200; heap MiB", mem.join(","));
}
