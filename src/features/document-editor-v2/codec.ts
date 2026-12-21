import type { JSONContent } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import type {
  CourseDocumentBlock as Block,
  RichTextNode,
} from "@/lib/course-documents/types";

export type { Block };
export const sizes = [
  "12",
  "14",
  "16",
  "18",
  "20",
  "24",
  "28",
  "32",
  "40",
  "48",
].map((n) => n + "px");
export const heights = ["1.2", "1.5", "1.8", "2"];
export const icons = ["💡", "⚠️", "🔍", "✅", "❌", "📌"];
export const uuid =
  /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
export function web(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !/^https?:\/\/[^\s\\]/i.test(value)
  )
    return false;
  try {
    const u = new URL(value);
    return !u.username && !u.password;
  } catch {
    return false;
  }
}
export function address(text: string) {
  const s = text.trim();
  const url = /^[a-z][\w+.-]*:/i.test(s) ? s : "https://" + s;
  return web(url) && !/\s/.test(url) ? url : "";
}
export function walk(node: JSONContent, visit: (n: JSONContent) => void) {
  visit(node);
  node.content?.forEach((c) => walk(c, visit));
}
export function check(node: JSONContent, temporary = false) {
  walk(node, (n) => {
    const a = n.attrs ?? {};
    if (
      n.type === "image" &&
      !(temporary && String(a.src).startsWith("blob:")) &&
      !web(a.src)
    )
      throw Error("이미지 처리가 끝나지 않았습니다.");
    if (
      (n.type === "buttonLink" && !String(a.label ?? "").trim()) ||
      (["buttonLink", "linkPreview"].includes(n.type!) &&
        (!web(a.url) || (a.imageUrl && !web(a.imageUrl))))
    )
      throw Error("버튼 또는 카드 주소를 확인해 주세요.");
    for (const m of n.marks ?? []) {
      if (m.type === "link" && !web(m.attrs?.href))
        throw Error("링크 주소를 확인해 주세요.");
      if (
        m.type === "textStyle" &&
        ((m.attrs?.fontSize &&
          !sizes.includes(m.attrs.fontSize) &&
          !/^\d{1,2}(?:\.\d{1,2})?(?:pt|px)$/.test(m.attrs.fontSize)) ||
          (m.attrs?.lineHeight &&
            !heights.includes(m.attrs.lineHeight) &&
            !/^\d{1,3}(?:\.\d{1,2})?(?:%|px)$/.test(m.attrs.lineHeight)))
      )
        throw Error("지원하지 않는 글자 서식입니다.");
    }
    if ((n.text?.length ?? 0) > 200000 || (n.content?.length ?? 0) > 500)
      throw Error("블록은 500개, 텍스트는 200,000자까지 저장할 수 있습니다.");
    if (n.type === "callout" && String(a.icon ?? "").length > 64)
      throw Error("콜아웃 아이콘이 너무 깁니다.");
    if (n.type === "heading" && ![1, 2, 3].includes(a.level))
      throw Error("제목 단계를 확인해 주세요.");
  });
}
function para(text: string, href?: string): JSONContent {
  return {
    type: "paragraph",
    content: text
      ? [
          {
            type: "text",
            text,
            ...(href ? { marks: [{ type: "link", attrs: { href } }] } : {}),
          },
        ]
      : [],
  };
}
function convert(b: Block): JSONContent {
  switch (b.type) {
    case "rich_text":
      return structuredClone(b.content);
    case "paragraph":
      return para(b.content);
    case "heading1":
    case "heading2":
      return {
        ...para(b.content),
        type: "heading",
        attrs: { level: b.type === "heading1" ? 1 : 2 },
      };
    case "image":
      return { type: "image", attrs: { src: b.url, alt: b.alt } };
    case "link":
      return para(b.label, b.url);
    case "cta":
      return { type: "buttonLink", attrs: { label: b.label, url: b.url } };
    case "ordered_list":
    case "unordered_list":
      return {
        type: b.type === "ordered_list" ? "orderedList" : "bulletList",
        content: b.items.map((item) => ({
          type: "listItem",
          content: [para(item)],
        })),
      };
    default:
      throw Error("알 수 없는 블록입니다.");
  }
}
export function normalizeCallout(n: JSONContent) {
  const first = n.content?.[0],
    start = first?.content?.[0];
  if (first?.type === "paragraph" && start?.text) {
    const match = start.text.match(
      /^\s*(\p{Extended_Pictographic}\uFE0F?(?:\u200d\p{Extended_Pictographic}\uFE0F?)*)(?:\s+|$)/u,
    );
    if (match && (!n.attrs?.icon || match[1] === n.attrs.icon)) {
      n.attrs = { ...n.attrs, icon: match[1] };
      start.text = start.text.slice(match[0].length);
      if (!start.text) first.content!.shift();
      if (!first.content!.length && n.content!.length > 1) n.content!.shift();
    }
  }
}
function compare(input: JSONContent, node: PMNode) {
  function attrs(source: JSONContent["attrs"], parsed: PMNode["attrs"]) {
    for (const key in source)
      if (
        source[key] != null &&
        JSON.stringify(source[key]) !== JSON.stringify(parsed[key])
      )
        throw Error("보존할 수 없는 속성이 있습니다.");
  }
  attrs(input.attrs, node.attrs);
  if (
    node.childCount !== (input.content?.length ?? 0) ||
    node.marks.length !== (input.marks?.length ?? 0)
  )
    throw Error("본문 구조를 보존할 수 없습니다.");
  for (const m of input.marks ?? [])
    attrs(m.attrs, node.marks.find((v) => v.type.name === m.type)!.attrs);
  node.forEach((child, _, i) => compare(input.content![i], child));
}
export function decode(blocks: Block[], schema: Schema) {
  const originals = new Map<string, { raw: Block; node: PMNode }>();
  const content = blocks.map((raw) => {
    if (!uuid.test(raw.id) || originals.has(raw.id))
      throw Error("블록 식별자가 중복되거나 올바르지 않습니다.");
    const input = convert(raw);
    if (
      input.type === "paragraph" &&
      input.content?.length === 1 &&
      !input.content[0].marks?.length
    ) {
      const legacy = input.content[0].text?.match(
        /^\s*(?:<|&lt;)aside(?:>|&gt;)([\s\S]*?)(?:<|&lt;)\/aside(?:>|&gt;)\s*$/i,
      );
      if (legacy) {
        input.type = "callout";
        input.content = legacy[1]
          .trim()
          .split(/\r?\n/)
          .map((line) => para(line));
      }
    }
    input.attrs = { ...input.attrs, blockId: raw.id };
    walk(input, (n) => {
      if (
        n.type === "blockquote" &&
        /^\s*\p{Extended_Pictographic}\uFE0F?(\s|$)/u.test(
          n.content?.[0].content?.[0].text ?? "",
        )
      )
        n.type = "callout";
      if (n.type === "callout") normalizeCallout(n);
    });
    check(input, true);
    const node = schema.nodeFromJSON(input);
    node.check();
    compare(input, node);
    originals.set(raw.id, { node, raw });
    return node.toJSON() as JSONContent;
  });
  if (!content.length)
    content.push({
      type: "paragraph",
      attrs: { blockId: crypto.randomUUID() },
    });
  const doc = { type: "doc", content };
  schema.nodeFromJSON(doc).check();
  return { doc, originals };
}
export function encode(
  doc: PMNode,
  originals: ReturnType<typeof decode>["originals"],
  temporary = false,
): Block[] {
  const ids = new Set<string>(),
    blocks: Block[] = [];
  check(doc.toJSON(), temporary);
  doc.forEach((n) => {
    const id = n.attrs.blockId;
    if (!uuid.test(id) || ids.has(id))
      throw Error("블록 식별자를 확인해 주세요.");
    ids.add(id);
    const before = originals.get(id);
    if (
      before &&
      (before.node.eq(n) ||
        JSON.stringify(before.node.toJSON()) === JSON.stringify(n.toJSON()))
    )
      blocks.push(before.raw);
    else {
      const content = structuredClone(n.toJSON()) as RichTextNode;
      if (content.attrs) delete content.attrs.blockId;
      blocks.push({ id, type: "rich_text", content });
    }
  });
  return blocks;
}
export function gateValid(blocks: Block[], id?: string | null) {
  return !!id && blocks.slice(0, -1).some((b) => b.id === id);
}
