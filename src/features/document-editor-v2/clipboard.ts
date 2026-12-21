import type { Editor, JSONContent } from "@tiptap/core";
import { DOMParser as PMParser } from "@tiptap/pm/model";
import { address, web, sizes, heights, normalizeCallout, walk } from "./codec";
import { remoteImage, linkInfo } from "./adapters";
import type { Photos } from "./media";

export function clean(
  html: string,
  files: File[],
  photos: Photos,
  warn: (s: string) => void,
) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = template.content;
  root
    .querySelectorAll(
      "script,style,iframe,object,svg,math,video,audio,embed,link,meta,base,template,noscript",
    )
    .forEach((el) => el.remove());
  for (const old of root.querySelectorAll(
    "aside,figure.callout,.notion-callout-block,[data-block-type=callout],[data-course-document-callout]",
  )) {
    const aside = document.createElement("aside");
    const icon = old.querySelector(
      ".icon,.course-document-callout-icon,.notion-record-icon",
    );
    const symbol = old.getAttribute("data-icon") || icon?.textContent?.trim();
    if (symbol) aside.dataset.icon = symbol.slice(0, 64);
    icon?.remove();
    aside.append(...old.childNodes);
    old.replaceWith(aside);
  }
  for (const box of root.querySelectorAll(
    "input[type=checkbox],.checkbox,.notion-to_do-block [role=checkbox]",
  )) {
    const li = box.closest("li");
    if (li) {
      li.setAttribute("data-type", "taskItem");
      li.parentElement?.setAttribute("data-type", "taskList");
      li.setAttribute(
        "data-checked",
        String(
          box.hasAttribute("checked") ||
            box.classList.contains("checkbox-on") ||
            box.getAttribute("aria-checked") === "true" ||
            li.dataset.checked === "true",
        ),
      );
    }
    box.remove();
  }
  const used = new Map<string, string>();
  const allowed = new Set(
    "p br div span a b strong i em u del s strike code pre blockquote aside ul ol li hr h1 h2 h3 table tr td th tbody thead tfoot col colgroup img mark label".split(
      " ",
    ),
  );
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    const tag = el.localName;
    if (!allowed.has(tag)) {
      el.replaceWith(...el.childNodes);
      continue;
    }
    const style = el.style;
    const styles = [
      ["font-size", sizes],
      ["line-height", heights],
      ["text-align", ["left", "right", "center", "justify"]],
      ["font-weight", ["bold", "700", "800", "900"]],
      ["font-style", ["italic"]],
      ["text-decoration", ["underline", "line-through"]],
    ].flatMap(([name, list]) => {
      const value = style.getPropertyValue(String(name));
      return list.includes(value) ? [name + ":" + value] : [];
    });
    const src = el.getAttribute("src") || "",
      href = el.getAttribute("href") || "";
    for (const a of [...el.attributes]) {
      if (
        [
          "title",
          "alt",
          "data-icon",
          "data-type",
          "data-checked",
          "data-kind",
          "data-label",
          "data-url",
          "data-title",
          "data-description",
        ].includes(a.name)
      )
        continue;
      if (
        [
          "width",
          "height",
          "start",
          "colspan",
          "rowspan",
          "colwidth",
          "data-colwidth",
        ].includes(a.name) &&
        /^\d{1,4}(,\d{1,4})*$/.test(a.value) &&
        (!["colspan", "rowspan"].includes(a.name) || Number(a.value) <= 100)
      )
        continue;
      el.removeAttribute(a.name);
    }
    if (styles.length) el.setAttribute("style", styles.join(";"));
    if (tag === "a" && href && address(href))
      el.setAttribute("href", address(href));
    if (tag !== "img") continue;
    try {
      let key = used.get(src);
      if (!key) {
        const file = files.shift();
        if (file) key = photos.stage(file);
        else if (photos.assets.has(src)) key = src;
        else if (
          /^data:image\/(jpeg|png|webp);base64,/i.test(src) &&
          src.length < 14000000
        ) {
          const binary = atob(src.split(",")[1]);
          key = photos.stage(
            new File(
              [Uint8Array.from(binary, (c) => c.charCodeAt(0))],
              "붙여넣기",
              { type: src.slice(5, src.indexOf(";")) },
            ),
          );
        } else key = photos.stage(() => remoteImage(src, photos.signal));
        if (src) used.set(src, key);
      }
      el.setAttribute("src", key);
    } catch (e) {
      warn((e as Error).message);
      el.replaceWith("[사진을 다시 첨부해 주세요]");
    }
  }
  return root;
}

export function refreshCard(
  editor: Editor,
  id: string,
  url: string,
  photos: Photos,
  fallback: boolean,
) {
  const request = linkInfo(url, photos.signal)
    .catch(() => null)
    .then((info) => {
      if (editor.isDestroyed || photos.signal.aborted) return;
      const tr = editor.state.tr;
      editor.state.doc.forEach((n, p) => {
        if (
          n.type.name !== "linkPreview" ||
          n.attrs.blockId !== id ||
          n.attrs.url !== url
        )
          return;
        if (info) tr.setNodeMarkup(p, undefined, { ...n.attrs, ...info });
        else if (fallback) {
          const schema = editor.schema;
          tr.replaceWith(
            p,
            p + n.nodeSize,
            schema.nodes.paragraph.create(
              { blockId: id },
              schema.text(url, [schema.marks.link.create({ href: url })]),
            ),
          );
        }
      });
      if (tr.docChanged)
        editor.view.dispatch(
          tr.setMeta("addToHistory", false).setMeta("ttService", true),
        );
    });
  photos.cards.add(request);
  void request.finally(() => photos.cards.delete(request));
}

export function paste(
  editor: Editor,
  data: DataTransfer,
  photos: Photos,
  warn: (s: string) => void,
  cards: boolean,
  plain = false,
  position?: number,
) {
  const text = data.getData("text/plain"),
    html = data.getData("text/html");
  const files = Array.from(data.files);
  const chain = editor.chain().focus();
  if (position != null) chain.setTextSelection(position);
  if (
    !plain &&
    cards &&
    web(text.trim()) &&
    !/\s/.test(text.trim()) &&
    !files.length &&
    !/<(?:img|table|aside)\b/i.test(html)
  ) {
    const url = text.trim();
    chain
      .insertContent({ type: "linkPreview", attrs: { url, title: url } })
      .run();
    editor.state.doc.forEach((n) => {
      if (
        n.type.name === "linkPreview" &&
        n.attrs.url === url &&
        n.attrs.title === url
      )
        refreshCard(editor, n.attrs.blockId, url, photos, true);
    });
    return true;
  }
  const nodes: JSONContent[] = [];
  if (!plain && html) {
    const root = clean(html, files, photos, warn);
    const parsed = PMParser.fromSchema(editor.schema)
      .parse(root, { preserveWhitespace: true })
      .toJSON() as JSONContent;
    walk(parsed, (n) => {
      if (n.type === "callout") normalizeCallout(n);
    });
    nodes.push(...(parsed.content ?? []));
  } else if (text) {
    const normalized = text.replace(/\r\n?/g, "\n");
    const asides =
      !plain &&
      !normalized.includes("```") &&
      /<aside\b[^>]*>[\s\S]*?<\/aside>/i.test(normalized);
    const groups = asides
      ? normalized.split(/<aside\b[^>]*>([\s\S]*?)<\/aside>/i)
      : [normalized];
    groups.forEach((group, i) => {
      if (asides && !group.trim()) return;
      const paragraphs = (asides ? group.trim() : group)
        .split("\n")
        .map((line) => ({
          type: "paragraph",
          content: line ? [{ type: "text", text: line }] : [],
        }));
      if (i % 2) {
        const callout = { type: "callout", content: paragraphs };
        normalizeCallout(callout);
        nodes.push(callout);
      } else nodes.push(...paragraphs);
    });
  }
  if (!plain)
    for (const file of files) {
      try {
        nodes.push({
          type: "image",
          attrs: { src: photos.stage(file), alt: file.name },
        });
      } catch (e) {
        warn((e as Error).message);
      }
    }
  if (!nodes.length) return true;
  if (
    nodes.length === 1 &&
    nodes[0].type === "paragraph" &&
    nodes[0].content?.length
  ) {
    if (plain) chain.unsetAllMarks();
    return chain.insertContent(nodes[0].content).run();
  }
  chain.insertContent(nodes).run();
  return true;
}
