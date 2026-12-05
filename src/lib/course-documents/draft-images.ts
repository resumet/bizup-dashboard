import type { CourseDocumentBlock, RichTextNode } from "./types";

function visitImages(node: RichTextNode, visit: (src: string) => void) {
  if (node.type === "image" && typeof node.attrs?.src === "string") visit(node.attrs.src);
  node.content?.forEach(child => visitImages(child, visit));
}

export function documentImageUrls(blocks: CourseDocumentBlock[]) {
  const urls = new Set<string>();
  for (const block of blocks) {
    if (block.type === "image") urls.add(block.url);
    if (block.type === "rich_text") visitImages(block.content, src => urls.add(src));
  }
  return urls;
}

function replaceNodeUrls(node: RichTextNode, uploads: Map<string, string>): RichTextNode {
  if (node.type === "image" && typeof node.attrs?.src === "string") {
    const src = uploads.get(node.attrs.src);
    if (src) return { ...node, attrs: { ...node.attrs, src } };
  }
  return node.content ? { ...node, content: node.content.map(child => replaceNodeUrls(child, uploads)) } : node;
}

export async function uploadDraftImages(
  blocks: CourseDocumentBlock[], files: ReadonlyMap<string, File>, upload: (file: File) => Promise<string>,
) {
  const uploads = new Map<string, string>();
  for (const src of documentImageUrls(blocks)) {
    if (!src.startsWith("blob:")) continue;
    const file = files.get(src);
    if (!file) throw new Error("임시 이미지 파일을 찾을 수 없습니다. 이미지를 다시 첨부해 주세요.");
    uploads.set(src, await upload(file));
  }
  if (!uploads.size) return { blocks, uploads };
  const savedBlocks = blocks.map((block): CourseDocumentBlock => {
    if (block.type === "image") return { ...block, url: uploads.get(block.url) ?? block.url };
    if (block.type === "rich_text") return { ...block, content: replaceNodeUrls(block.content, uploads) };
    return block;
  });
  return { blocks: savedBlocks, uploads };
}
