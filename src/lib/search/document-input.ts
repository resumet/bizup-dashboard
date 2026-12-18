import { createHash } from "node:crypto";
import { Parser } from "htmlparser2";
import { prepareEmbeddingChunks, type EmbeddingNameMask } from "./privacy";

export type SearchSourceInput = {
  body: string | null;
  identifiers: (string | null)[];
  format: "text" | "html";
  title: string | null;
};

const excluded = new Set(["head", "script", "style", "template", "noscript", "iframe", "object", "embed", "canvas", "svg", "math", "select", "textarea"]);
const blocks = new Set(["address", "article", "aside", "blockquote", "br", "div", "dl", "dt", "dd", "figure", "figcaption",
  "footer", "header", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "li", "main", "nav", "ol", "p", "pre", "section", "table", "td", "th", "tr", "ul"]);

function htmlText(html: string) {
  const parts: string[] = [];
  const hidden: boolean[] = [];
  const parser = new Parser({
    onopentag(tag, attrs) {
      const invisible = hidden.at(-1) || excluded.has(tag) || "hidden" in attrs || attrs["aria-hidden"]?.toLowerCase() === "true"
        || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!\s*important\s*)?(?:;|$)/iu.test(attrs.style ?? "");
      hidden.push(Boolean(invisible));
      if (!invisible && blocks.has(tag)) parts.push("\n");
    },
    ontext(text) { if (!hidden.at(-1)) parts.push(text); },
    onclosetag(tag) { if (!hidden.pop() && blocks.has(tag)) parts.push("\n"); },
  }, { decodeEntities: true });
  parser.end(html);
  return parts.join("").replace(/\s+/gu, " ").trim();
}

export function guideHtmlSearchFields(html: string) {
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
  const visible = htmlText(html);
  return { html_visible_text: visible, html_search_fingerprint: digest(html) + ":" + digest(visible) };
}

export function prepareSourceChunks(source: SearchSourceInput, workspaceMask?: EmbeddingNameMask) {
  if (source.format !== "html" && source.format !== "text") throw new Error("지원하지 않는 검색 원본 형식입니다.");
  const body = source.format === "html" ? htmlText(source.body ?? "") : source.body;
  const text = [source.title, body].filter(Boolean).join("\n");
  return prepareEmbeddingChunks(text, source.identifiers.filter((name): name is string => Boolean(name)), workspaceMask);
}
