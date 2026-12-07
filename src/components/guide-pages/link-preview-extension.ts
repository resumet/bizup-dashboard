import { Node } from "@tiptap/core";
import type { DOMOutputSpec, Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { previewDetails, previewUrl } from "@/lib/guide-pages/link-preview";

export const GuideLinkPreview = Node.create({
  name: "linkPreview",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      url: { default: "", parseHTML: el => el.getAttribute("href") },
      title: { default: "", parseHTML: el => el.querySelector("strong")?.textContent?.slice(0, 300) || "" },
      description: { default: "", parseHTML: el => el.querySelector("span")?.textContent?.slice(0, 500) || "" },
      imageUrl: { default: null, parseHTML: el => previewUrl(el.querySelector("img")?.getAttribute("src"))?.href ?? "" },
    };
  },
  parseHTML() {
    return [{ tag: "a[data-guide-link-preview]", priority: 1001, getAttrs: el => previewUrl(el.getAttribute("href")) ? {} : false }];
  },
  renderHTML({ node }) {
    const card = previewDetails(node.attrs);
    if (!card) return ["div"];
    const children: DOMOutputSpec[] = [];
    if (card.imageUrl) children.push(["img", { src: card.imageUrl, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }]);
    children.push(["strong", card.title]);
    if (card.description) children.push(["span", card.description]);
    children.push(["small", card.host]);
    return ["a", { "data-guide-link-preview": "", class: "guide-link-preview", href: card.url, target: "_blank", rel: "noopener noreferrer" }, ...children];
  },
  renderText({ node }) { return node.attrs.url; },
});

export function pastedPreviewLink(data: DataTransfer | null, slice: Slice) {
  const block = slice.content.firstChild;
  if (slice.content.childCount !== 1 || block?.type.name !== "paragraph" || block.childCount !== 1) return null;
  const inline = block.firstChild;
  if (!inline?.isText || inline.marks.some(mark => mark.type.name === "code")) return null;
  const link = data?.getData("text/html") && inline.marks.find(mark => mark.type.name === "link");
  const url = link ? previewUrl(link.attrs.href) : previewUrl(data?.getData("text/plain") || data?.getData("text/uri-list"));
  if (!url) return null;
  const label = inline.text?.trim() ?? "";
  return { url: url.href, title: link && !previewUrl(label) ? label.slice(0, 300) : "" };
}

async function fillPreview(view: EditorView, blockId: string, url: string) {
  try {
    const response = await fetch("/api/guide-pages/link-preview", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }), signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return;
    const info = await response.json();
    if (view.isDestroyed || (!info.title && !info.description && !info.imageUrl)) return;
    const tr = view.state.tr;
    tr.doc.descendants((node, pos) => {
      if (node.type.name === "linkPreview" && node.attrs.blockId === blockId && node.attrs.url === url) {
        tr.setNodeMarkup(pos, undefined, {
          ...node.attrs, title: info.title || node.attrs.title, description: info.description || node.attrs.description,
          imageUrl: previewUrl(info.imageUrl)?.href ?? "",
        });
      }
    });
    if (tr.docChanged) view.dispatch(tr.setMeta("addToHistory", false).setMeta("guideLinkMetadata", true));
  } catch { /* The URL card remains usable when metadata is unavailable. */ }
}

async function loadPreview(view: EditorView, blockId: string, url: string, pending: Set<Promise<void>>) {
  const request = fillPreview(view, blockId, url);
  pending.add(request);
  try { await request; } finally { pending.delete(request); }
}

export function refreshSavedGuidePreviews(view: EditorView, pending: Set<Promise<void>>) {
  const cards: { blockId: string; url: string }[] = [];
  view.state.doc.descendants(node => {
    if (node.type.name === "linkPreview" && node.attrs.imageUrl == null && node.attrs.blockId && previewUrl(node.attrs.url)) {
      cards.push({ blockId: node.attrs.blockId, url: node.attrs.url });
    }
  });
  const queue = cards.values();
  async function loadNext() {
    for (const card of queue) {
      if (view.isDestroyed) break;
      await loadPreview(view, card.blockId, card.url, pending);
    }
  }
  for (let i = 0; i < Math.min(3, cards.length); i++) void loadNext();
}

export function pasteGuideLink(view: EditorView, data: DataTransfer | null, slice: Slice, pending: Set<Promise<void>>) {
  const { selection, schema } = view.state;
  if (selection.$from.parent.type.spec.code) return false;
  const link = pastedPreviewLink(data, slice);
  if (!link) return false;
  const blockId = crypto.randomUUID();
  const card = schema.nodes.linkPreview.create({ ...link, blockId });
  const tr = view.state.tr.replaceSelectionWith(card, false);
  if (!tr.docChanged) return false;
  view.dispatch(tr.setMeta("paste", true).setMeta("uiEvent", "paste").scrollIntoView());
  void loadPreview(view, blockId, link.url, pending);
  return true;
}
