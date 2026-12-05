import type { CourseDocumentBlock, RichTextNode } from "@/lib/course-documents/types";

export function guideUsesImage(blocks: CourseDocumentBlock[], pathname: string) {
  function matches(value: unknown) {
    if (typeof value !== "string") return false;
    try { return new URL(value).pathname === pathname; } catch { return false; }
  }
  function nodeUsesImage(node: RichTextNode): boolean {
    return (node.type === "image" && matches(node.attrs?.src)) || Boolean(node.content?.some(nodeUsesImage));
  }
  return blocks.some(block => (block.type === "image" && matches(block.url))
    || (block.type === "rich_text" && nodeUsesImage(block.content)));
}
