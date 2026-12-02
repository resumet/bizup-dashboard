import { DEFAULT_CALLOUT_ICON } from "@/lib/course-documents/callout";
import { repairCourseDocumentCallouts } from "@/lib/course-documents/rich-text";
import type { CourseDocumentBlock, RichTextNode } from "@/lib/course-documents/types";

export type ContractInquiry = {
  id: string; parent_id: string | null; author_role: "viewer" | "admin"; message: string;
  quote: string | null; quote_start: number | null; created_at: string;
};
export type ContractSelection = { quote: string; start: number };

// A DOM Range counts UTF-16 text units; markup, images and line breaks add no units.
export function contractRangeText(blocks: CourseDocumentBlock[]) {
  function richText(node: RichTextNode): string {
    if (node.type === "text") return node.text ?? "";
    if (node.type === "buttonLink") {
      if (!URL.canParse(String(node.attrs?.url)) || !/^https?:$/i.test(new URL(String(node.attrs?.url)).protocol)) return "";
      return typeof node.attrs?.label === "string" ? node.attrs.label : "자세히 보기";
    }
    const icon = node.type === "callout" ? String(node.attrs?.icon ?? DEFAULT_CALLOUT_ICON) : "";
    return icon + (node.content ?? []).map(richText).join("");
  }
  return repairCourseDocumentCallouts(blocks).map((block) => {
    if (block.type === "rich_text") return richText(block.content);
    if ("content" in block) return block.content;
    if ("items" in block) return block.items.join("");
    return "label" in block ? block.label : "";
  }).join("").replace(/\r\n?/g, "\n");
}
