import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export function createEditorFixture(course) {
  const token = "a".repeat(48);
  const doc = {
    id: randomUUID(),
    course_id: course.id,
    courses: course,
    title: "릴스 제목",
    slug: "fixture-dm",
    status: "draft",
    updated_at: new Date().toISOString(),
    content: [
      { id: randomUUID(), type: "paragraph", content: "공개 본문" },
      { id: randomUUID(), type: "paragraph", content: "두 번째 문단" },
    ],
  };
  const material = {
    title: doc.title,
    position: 1,
    dm_material_description: "외부 DM 자료",
    document_id: doc.id,
  };
  const settings = {
    course_id: course.id,
    workspace_id: course.workspace_id,
    external_edit_enabled: true,
    instagram_total_count: 1,
  };
  return {
    respond(table, method, body, single, send) {
      if (table === "personnel_access") {
        send(200, true);
        return true;
      }
      if (table === "save_external_instagram_document") {
        assert.equal(body.p_document_id, doc.id);
        assert.equal(body.p_token, token);
        doc.content = body.p_content;
        doc.status = "draft";
        send(200, null);
        return true;
      }
      if (table === "course_documents" && method === "PATCH") {
        Object.assign(doc, body, { updated_at: new Date().toISOString() });
        send(204);
        return true;
      }
      const row = {
        course_documents: doc,
        course_instagram_materials: material,
        course_document_settings: settings,
      }[table];
      if (!row) return false;
      send(200, single ? row : [row]);
      return true;
    },
    async verify({ page }, origin) {
      assert.equal(new URL(origin).hostname, "127.0.0.1");
      page.setDefaultTimeout(9000);
      page.on("pageerror", (e) =>
        console.log("Local browser error", e.message.slice(0, 110)),
      );
      page.on("response", (response) => {
        if (response.status() >= 400)
          console.log(
            "Local HTTP",
            response.status(),
            new URL(response.url()).pathname.split("/").slice(0, 3).join("/"),
          );
      });
      const edit = page.locator(".tt-prose"),
        button = (name) => page.getByRole("button", { name, exact: true }),
        title = page.getByLabel("문서 제목");
      const saved = async () =>
        page.getByText("저장됨", { exact: true }).waitFor();
      async function type(text) {
        await edit.click();
        await page.keyboard.press("Control+End");
        await page.keyboard.insertText(text);
      }
      const admin =
        origin + "/services/instagram-management/documents/" + doc.id;
      await page.goto(admin + "?preview=1");
      await page.locator("article").getByText("공개 본문").waitFor();
      await button("편집").click();
      assert.equal(await title.inputValue(), doc.title);
      assert.equal(await title.isEditable(), false);
      await type(" 관리자 수정");
      await page
        .getByLabel("공개 상태", { exact: true })
        .selectOption("published");
      const boundary = doc.content[0].id;
      await page.getByLabel("리드게이트 위치").selectOption(boundary);
      await button("저장").click();
      await saved();
      assert.equal(doc.status, "published");
      assert.equal(doc.lead_gate_after_block_id, boundary);
      assert.equal(doc.lead_gate_enabled, true);
      await page.goto(admin);
      await edit.getByText(/관리자 수정/).waitFor();
      await page.goto(origin + "/article/" + doc.slug);
      await page.locator("article").getByText("공개 본문").waitFor();
      assert.equal(await edit.count(), 0);
      console.log("Admin DM, gate ID, save, reopen and public renderer OK");
      await page.goto(origin + "/write/" + token + "/" + doc.id);
      await edit.waitFor();
      assert.equal(await title.inputValue(), material.dm_material_description);
      assert.equal(await page.getByLabel("공개 상태").count(), 0);
      await type(" 외부 수정");
      await button("저장").click();
      await saved();
      await page.goto(admin);
      await edit.getByText(/외부 수정/).waitFor();
      assert.equal(doc.status, "draft");
      assert.equal(doc.title, "릴스 제목");
      console.log("External DM, fixed titles, PATCH, admin reopen OK");
      await verifyPublishedLayout(page, origin, doc.slug);
      const guide = randomUUID(),
        versions = [];
      await page.route("**/api/guide-pages/" + guide, async (route) => {
        const data = route.request().postDataJSON();
        versions.push(data.version);
        assert.equal(data.mode, "rich");
        await route.fulfill({ json: { version: data.version + 1 } });
      });
      await page.goto(
        origin + "/services/guide-pages/" + guide + "?new=1&mode=rich",
      );
      await title.fill("안내 글");
      await type("안내 본문");
      await button("저장").click();
      await saved();
      await page.getByLabel("공유 제목").fill("카드 수정");
      await button("저장").click();
      await saved();
      assert.deepEqual(versions, [0, 1]);
      console.log("Guide body + card-only revision save OK");
      const methods = [],
        templateId = randomUUID();
      await page.route("**/api/contracts/templates**", async (route) => {
        const req = route.request();
        methods.push(req.method());
        await route.fulfill({
          json: {
            template: {
              id: templateId,
              ...req.postDataJSON(),
              updatedAt: new Date().toISOString(),
            },
          },
        });
      });
      await page.goto(origin + "/services/contracts/templates");
      await button("첫 템플릿 만들기").click();
      await edit.waitFor();
      await page.getByLabel("템플릿 이름").fill("샘플 계약");
      await button("저장하기").click();
      await saved();
      await type("계약 수정");
      await button("저장하기").click();
      await saved();
      assert.deepEqual(methods, ["POST", "PUT"]);
      console.log("Contract template, POST then PUT OK");
      let campaign;
      await page.route("**/api/admin/warmup/campaigns**", async (route) => {
        const req = route.request();
        if (req.method() === "GET")
          return route.fulfill({
            json: {
              rows: [],
              courses: [{ ...course, status: "ongoing" }],
              permissions: { edit: true },
              origin,
              ready: true,
            },
          });
        const next = req.postDataJSON();
        campaign = {
          ...next,
          id: campaign?.id ?? randomUUID(),
          revision: (next.revision ?? 0) + 1,
          status: "draft",
          version: 0,
        };
        await route.fulfill({ json: campaign });
      });
      await page.goto(origin + "/services/warmup");
      await button("새 캠페인").click();
      await page.getByPlaceholder("choco-3").fill("test-draft");
      await button("글 작성").click();
      await title.fill("읽을거리");
      await type("첫 문장");
      await button("저장").click();
      await edit.waitFor({ state: "hidden" });
      const reading = campaign.draft.days[0].readings[0];
      await button("읽을거리").click();
      await type(" 추가 문장");
      await button("저장").click();
      await edit.waitFor({ state: "hidden" });
      assert.equal(campaign.draft.days[0].readings.length, 1);
      assert.equal(campaign.draft.days[0].readings[0].id, reading.id);
      assert.equal(campaign.revision, 2);
      console.log("Campaign draft add/update and close OK");
    },
  };
}

async function verifyPublishedLayout(page, origin, slug) {
  const editor = page.locator(".tt-prose");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await editor.click();
  await page.keyboard.press("Control+a");
  const png = await editor.evaluate((el) => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 90;
    const src = canvas.toDataURL();
    const data = new DataTransfer();
    data.setData("text/html", [
      '<p>평소 불편했던 물건 하나를 떠올리고, 그 물건을 먼저 써 본 사람들의 이야기를 읽어 보세요.</p>',
      '<h2><mark>1단계 · 내 불편을 한 문장으로 적기</mark></h2>',
      '<p>“배수관에 걸려서 문이 안 닫혀요.”</p>',
      '<p>→ 설치할 수 있는 폭과 깊이가 표시돼 있나?</p>',
      '<p><span style="font-size: 24px; line-height: 1.5">다음 단계</span></p>',
      '<ol start="3"><li>노트북</li><li>필기구</li></ol>',
      '<table><tbody><tr><th colwidth="160">구분</th><th colwidth="400">시간</th></tr>',
      '<tr><td colwidth="160">실습</td><td colwidth="400">오후 7시</td></tr></tbody></table>',
      '<img src="' + src + '" width="240" alt="준비물 사진">',
    ].join(""));
    el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
    return src.split(",")[1];
  });
  await page.route("**/api/instagram-management/images", (route) =>
    route.fulfill({ json: { url: origin + "/layout-fixture.png" } }));
  await page.route("**/layout-fixture.png", (route) =>
    route.fulfill({ contentType: "image/png", body: Buffer.from(png, "base64") }));

  let reference, editorWidth;
  async function check(root, mobile = false) {
    const metrics = await root.locator("mark").evaluate((mark) => {
      const heading = mark.closest("h1,h2,h3,h4");
      const first = heading.nextElementSibling;
      const second = first.nextElementSibling;
      const styles = (el) => {
        const css = getComputedStyle(el);
        return Object.fromEntries([
          "fontSize", "fontWeight", "lineHeight", "letterSpacing", "wordBreak",
          "marginTop", "marginBottom", "padding", "borderRadius", "backgroundColor",
        ].map((name) => [name, css[name]]));
      };
      return {
        heading: styles(heading), mark: styles(mark), paragraph: styles(first),
        custom: styles(second.nextElementSibling.querySelector("span")),
        gap: second.getBoundingClientRect().top - first.getBoundingClientRect().bottom,
      };
    });
    if (!reference) {
      assert.equal(metrics.paragraph.fontSize, "16px");
      assert.equal(metrics.paragraph.lineHeight, "26.4px");
      assert.ok(Math.abs(metrics.gap - 5.12) < 0.05);
      assert.equal(metrics.heading.fontSize, "24.8px");
      assert.equal(metrics.mark.backgroundColor, "rgb(255, 255, 0)");
      assert.equal(metrics.mark.padding, "0px");
      assert.equal(metrics.mark.borderRadius, "0px");
      assert.equal(metrics.custom.fontSize, "24px");
      assert.equal(metrics.custom.lineHeight, "36px");
      reference = metrics;
    } else {
      assert.deepEqual(metrics, reference);
    }
    const width = await root.locator("mark").evaluate((el) => el.closest(".document-content").clientWidth);
    if (!editorWidth) editorWidth = width;
    if (await root.evaluate((el) => !!el.closest(".tt-paper"))) assert.equal(width, editorWidth);
    const photo = root.locator('img[alt="준비물 사진"]');
    await photo.evaluate((image) => image.decode());
    assert.equal(await photo.evaluate((image) => image.clientWidth), 240);
    assert.equal(await root.locator("ol").evaluate((list) => list.start), 3);
    const widths = await root.locator("th").evaluateAll((cells) =>
      cells.map((cell) => cell.getBoundingClientRect().width));
    assert.equal(widths.length, 2);
    assert.ok(Math.abs(widths[0] - 160) <= 1 && Math.abs(widths[1] - 400) <= 1, JSON.stringify(widths));
    if (mobile) {
      assert.ok(await root.locator("table").evaluate(({ parentElement }) =>
        parentElement.scrollWidth > parentElement.clientWidth));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    }
  }

  await check(editor);
  await button("미리보기").click();
  await check(page.locator("article"));
  await button("편집").click();
  await page.getByLabel("리드게이트 위치").selectOption("");
  await page.getByLabel("공개 상태", { exact: true }).selectOption("published");
  await button("저장").click();
  await page.getByText("저장됨", { exact: true }).waitFor();
  await page.reload();
  await check(editor);
  await page.goto(origin + "/article/" + slug);
  await check(page.locator("article"));
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 800 });
  await check(page.locator("article"), true);
  await page.setViewportSize(viewport);
  console.log("Editor, preview, reload, public and mobile typography, list, columns and image OK");
}
