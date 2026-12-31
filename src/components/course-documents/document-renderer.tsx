import {colorHex,contrast} from "@/lib/email-nurturing/letter-colors";
import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import { LockKeyhole } from "lucide-react";

import type { CourseDocumentBlock, RichTextMark, RichTextNode } from "@/lib/course-documents/types";
import { DEFAULT_CALLOUT_ICON } from "@/lib/course-documents/callout";
import { repairCourseDocumentCallouts } from "@/lib/course-documents/rich-text";
import { previewDetails } from "@/lib/guide-pages/link-preview";
import { publicArticleImageSrc } from "@/lib/course-documents/pdf-asset-url";
import { isDocumentFontSize, isDocumentLineHeight } from "@/lib/course-documents/typography";
import { cn } from "@/lib/utils";

type DocumentRendererVariant = "default" | "contract";

const URL_PATTERN = /(https?:\/\/[^\s]+)/gu;
const ALLOWED_TEXT_ALIGNMENTS = new Set(["left", "center", "right", "justify"]);

function linkedText(value: string) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of value.matchAll(URL_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) parts.push(value.slice(cursor, index));
    const raw = match[0];
    const trailing = raw.match(/[),.!?]+$/u)?.[0] ?? "";
    const url = trailing ? raw.slice(0, -trailing.length) : raw;
    parts.push(<a key={`${index}-${url}`} className="font-medium text-primary underline underline-offset-4" href={url} target="_blank" rel="noopener noreferrer">{url}</a>);
    if (trailing) parts.push(trailing);
    cursor = index + raw.length;
  }
  if (cursor < value.length) parts.push(value.slice(cursor));
  return parts;
}

function safeExternalUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function applyMarks(content: ReactNode, marks: RichTextMark[] | undefined, key: string, contract: boolean): ReactNode {
  return (marks ?? []).reduce<ReactNode>((child, mark, index) => {
    const markKey = `${key}-mark-${index}`;
    if (mark.type === "bold") return <strong key={markKey}>{child}</strong>;
    if (mark.type === "italic") return <em key={markKey}>{child}</em>;
    if (mark.type === "underline") return <u key={markKey} className={contract ? "decoration-foreground/35 underline-offset-3" : undefined}>{child}</u>;
    if (mark.type === "strike") return <s key={markKey}>{child}</s>;
    if (mark.type === "highlight") return <mark key={markKey} className={contract ? "rounded-sm bg-yellow-200 px-0.5 text-inherit" : undefined}>{child}</mark>;
    if (mark.type === "textStyle") {
      const fontSize = isDocumentFontSize(mark.attrs?.fontSize) ? mark.attrs.fontSize : undefined;
      const lineHeight = isDocumentLineHeight(mark.attrs?.lineHeight) ? mark.attrs.lineHeight : undefined;
      return fontSize || lineHeight ? <span key={markKey} style={{ fontSize, lineHeight }}>{child}</span> : child;
    }
    if (mark.type === "code") return <code key={markKey} className={contract ? "rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em]" : undefined}>{child}</code>;
    if (mark.type === "link") {
      const href = safeExternalUrl(mark.attrs?.href);
      return href ? <a key={markKey} className={contract ? "font-medium text-primary underline decoration-primary/35 underline-offset-4 transition-colors hover:decoration-primary" : undefined} href={href} target="_blank" rel="noopener noreferrer">{child}</a> : child;
    }
    return child;
  }, content);
}

function textBlockStyle(attrs: RichTextNode["attrs"]): CSSProperties | undefined {
  const textAlign = typeof attrs?.textAlign === "string" && ALLOWED_TEXT_ALIGNMENTS.has(attrs.textAlign)
    ? attrs.textAlign as CSSProperties["textAlign"]
    : undefined;
  return textAlign ? { textAlign } : undefined;
}

function documentImage(src: string, alt: string, articleSlug?: string) {
  return <Image src={articleSlug ? publicArticleImageSrc(src, articleSlug) : src} alt={alt} width={1200} height={675} sizes="(max-width: 768px) 100vw, 768px" className="h-auto w-full object-contain" unoptimized />;
}

function integerAttribute(value: unknown) {
  const number = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) ? number : undefined;
}

// Tiptap stores one width per physical column, including each part of a merged cell.
function tableLayout(table: RichTextNode) {
  const minColumnWidth = 25;
  const columns: (number | undefined)[] = [];
  for (const cell of table.content?.[0]?.content ?? []) {
    const span = integerAttribute(cell.attrs?.colspan) ?? 1;
    if (span < 1 || columns.length + span > 1000) return;
    const widths = cell.attrs?.colwidth;
    for (let index = 0; index < span; index++) {
      const width = Array.isArray(widths) ? integerAttribute(widths[index]) : undefined;
      columns.push(width && width > 0 ? Math.max(minColumnWidth, width) : undefined);
    }
  }
  if (!columns.some(Boolean)) return;
  const total = columns.reduce<number>((sum, width) => sum + (width ?? minColumnWidth), 0);
  // Unspecified columns share the remaining space. Fully sized tables keep their exact width.
  const flexible = columns.includes(undefined);
  const style: CSSProperties = flexible
    ? { width: "100%", minWidth: total }
    : { width: total };
  return { columns, style, flexible };
}

function renderRichTextNode(node: RichTextNode, key: string, variant: DocumentRendererVariant, articleSlug?: string, editorPreview = false): ReactNode {
  const contract = variant === "contract";
  if (node.type === "text") return applyMarks(node.text ?? "", node.marks, key, contract);
  if (node.type === "hardBreak") return <br key={key} />;
  if (node.type === "horizontalRule") return <hr key={key} className={contract ? "my-10 border-black/10" : undefined} />;

  if (node.type === "image") {
    if (node.attrs?.leadGatePlaceholder === true && !node.attrs.src) {
      return <div key={key} aria-hidden="true" className="my-8 grid aspect-video place-items-center rounded-2xl border bg-muted/50 text-muted-foreground/60"><LockKeyhole className="size-8" /></div>;
    }
    const value = node.attrs?.src;
    const src = editorPreview && typeof value === "string" && value.startsWith("blob:") ? value : safeExternalUrl(value);
    if (!src) return null;
    const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
    const width = integerAttribute(node.attrs?.width);
    const style: CSSProperties | undefined = width && width > 0
      ? { width, ...(contract && { boxSizing: "content-box", maxWidth: "calc(100% - 2px)" }) }
      : undefined;
    return <figure key={key} style={style} className={contract ? "my-8 overflow-hidden rounded-2xl border bg-muted/20" : undefined}>{documentImage(src, alt, articleSlug)}</figure>;
  }

  if (node.type === "linkPreview") {
    const card = previewDetails(node.attrs);
    return card && <a key={key} className="guide-link-preview" href={card.url} target="_blank" rel="noopener noreferrer">
      {card.imageUrl && <Image src={card.imageUrl} alt="" width={1200} height={630} unoptimized referrerPolicy="no-referrer" />}
      <strong>{card.title}</strong>
      {card.description && <span>{card.description}</span>}
      <small>{card.host}</small>
    </a>;
  }
  if (node.type === "buttonLink") {
    const href = safeExternalUrl(node.attrs?.url);
    const label = typeof node.attrs?.label === "string" ? node.attrs.label : "자세히 보기";
    if (!href) return null;
    const bg=colorHex(node.attrs?.buttonColor);
    if (!contract) return <div key={key} data-kind="buttonLink"><a style={bg?{backgroundColor:bg,color:contrast(bg)}:undefined} href={href} target="_blank" rel="noopener noreferrer">{label}</a></div>;
    return <p key={key} className="py-3 text-center"><a className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-6 font-semibold text-primary-foreground transition-opacity hover:opacity-90" href={href} target="_blank" rel="noopener noreferrer">{label}</a></p>;
  }

  const children = node.content?.map((child, index) => renderRichTextNode(child, `${key}-${index}`, variant, articleSlug, editorPreview)) ?? null;
  if (node.type === "callout" && !contract) {
    const icon = typeof node.attrs?.icon === "string" ? node.attrs.icon : DEFAULT_CALLOUT_ICON;
    return <aside key={key} data-icon={icon} data-course-document-callout="">{children}</aside>;
  }
  if (node.type === "callout") return (
    <div key={key} className="course-document-callout" data-course-document-callout="" data-icon={typeof node.attrs?.icon === "string" ? node.attrs.icon : DEFAULT_CALLOUT_ICON}>
      <span className="course-document-callout-icon" aria-hidden="true">{typeof node.attrs?.icon === "string" ? node.attrs.icon : DEFAULT_CALLOUT_ICON}</span>
      <div className="course-document-callout-content" data-callout-content="">{children}</div>
    </div>
  );
  if (node.type === "table") {
    const layout = tableLayout(node);
    return (
      <div key={key} className={contract ? cn("my-4 max-w-full overflow-x-auto rounded border", layout && !layout.flexible && "w-fit") : "tableWrapper"}>
        <table
          style={layout?.style}
          className={contract ? cn("border-collapse text-left text-[16px] leading-[2]", layout ? "table-fixed [overflow-wrap:anywhere]" : "w-full") : undefined}
        >
          {layout && (
            <colgroup>
              {layout.columns.map((width, index) => <col key={index} style={{ width }} />)}
            </colgroup>
          )}
          <tbody>{children}</tbody>
        </table>
      </div>
    );
  }
  if (node.type === "tableRow") return <tr key={key} className={contract ? "border-b last:border-b-0" : undefined}>{children}</tr>;
  if (node.type === "tableHeader") {
    return <th key={key} style={{backgroundColor:colorHex(node.attrs?.fill),color:colorHex(node.attrs?.ink)}} colSpan={typeof node.attrs?.colspan === "number" ? node.attrs.colspan : 1} rowSpan={typeof node.attrs?.rowspan === "number" ? node.attrs.rowspan : 1} className={contract ? "border-r bg-muted/60 text-center font-semibold last:border-r-0 px-2 py-1.5" : undefined}>{children}</th>;
  }
  if (node.type === "tableCell") {
    return <td key={key} style={{backgroundColor:colorHex(node.attrs?.fill),color:colorHex(node.attrs?.ink)}} colSpan={typeof node.attrs?.colspan === "number" ? node.attrs.colspan : 1} rowSpan={typeof node.attrs?.rowspan === "number" ? node.attrs.rowspan : 1} className={contract ? "border-r align-top last:border-r-0 px-2 py-1.5" : undefined}>{children}</td>;
  }
  if (node.type === "taskList") return <ul key={key} data-type="taskList" className={contract ? "list-none space-y-2 p-0" : undefined}>{children}</ul>;
  if (node.type === "taskItem") {
    const checked = node.attrs?.checked === true;
    if (!contract) return (
      <li key={key}>
        <label><input type="checkbox" checked={checked} disabled aria-label={checked ? "완료됨" : "미완료"} /></label>
        <div>{children}</div>
      </li>
    );
    return (
      <li key={key} className="flex items-start gap-2.5">
        <input type="checkbox" checked={checked} readOnly aria-label={checked ? "완료됨" : "미완료"} className="mt-2 block size-4 shrink-0 accent-primary" />
        <div className={checked ? "min-w-0 flex-1 text-muted-foreground line-through" : "min-w-0 flex-1"}>{children}</div>
      </li>
    );
  }
  if (node.type === "heading") {
    const style = textBlockStyle(node.attrs);
    if (variant === "contract") {
      if (node.attrs?.level === 1) return <h1 key={key} style={style} className="whitespace-pre-wrap py-2 text-center text-2xl font-bold tracking-[-0.04em]">{children}</h1>;
      if (node.attrs?.level === 2) return <h2 key={key} style={style} className="whitespace-pre-wrap pt-5 text-base font-bold">{children}</h2>;
      return <h3 key={key} style={style} className="whitespace-pre-wrap pt-4 text-[15px] font-semibold">{children}</h3>;
    }
    if (node.attrs?.level === 1) return <h2 key={key} style={style} data-heading-level={1}>{children}</h2>;
    if (node.attrs?.level === 2) return <h3 key={key} style={style} data-heading-level={2}>{children}</h3>;
    return <h4 key={key} style={style} data-heading-level={3}>{children}</h4>;
  }
  if (node.type === "paragraph") return <p key={key} style={textBlockStyle(node.attrs)} className={variant === "contract" ? "whitespace-pre-wrap min-h-[2em] break-words leading-[2]" : undefined}>{children}</p>;
  if (node.type === "bulletList") return <ul key={key} className={variant === "contract" ? "list-disc pl-6 space-y-0 leading-[2]" : undefined}>{children}</ul>;
  if (node.type === "orderedList") return <ol key={key} start={integerAttribute(node.attrs?.start)} className={variant === "contract" ? "list-decimal pl-6 space-y-0 leading-[2]" : undefined}>{children}</ol>;
  if (node.type === "listItem") return <li key={key} className={contract ? "pl-1" : undefined}>{children}</li>;
  if (node.type === "blockquote") return <blockquote key={key} className={contract ? "border-l-3 border-primary/35 pl-5 text-muted-foreground" : undefined}>{children}</blockquote>;
  if (node.type === "codeBlock") return <pre key={key} className={contract ? "overflow-x-auto rounded-xl bg-neutral-950 p-5 font-mono text-sm leading-7 text-neutral-100" : undefined}><code>{children}</code></pre>;
  return null;
}

export function DocumentRenderer({ blocks, variant = "default", articleSlug, editorPreview = false }: { blocks: CourseDocumentBlock[]; variant?: DocumentRendererVariant; articleSlug?: string; editorPreview?: boolean }) {
  return (
    <div className={variant === "contract" ? "space-y-0" : "document-content"}>
      {repairCourseDocumentCallouts(blocks).map((block) => {
        if (block.type === "rich_text") return renderRichTextNode(block.content, block.id, variant, articleSlug, editorPreview);
        if (block.type === "heading1") return variant === "contract"
          ? <h1 key={block.id} className="whitespace-pre-wrap py-2 text-center text-2xl font-bold tracking-[-0.04em]">{block.content}</h1>
          : <h2 key={block.id} data-heading-level={1}>{block.content}</h2>;
        if (block.type === "heading2") return variant === "contract"
          ? <h2 key={block.id} className="whitespace-pre-wrap pt-5 text-base font-bold">{block.content}</h2>
          : <h3 key={block.id} data-heading-level={2}>{block.content}</h3>;
        if (block.type === "paragraph") return <p key={block.id} className={variant === "contract" ? "whitespace-pre-wrap min-h-[2em] break-words leading-[2]" : undefined}>{linkedText(block.content)}</p>;
        if (block.type === "unordered_list") return <ul key={block.id} className={variant === "contract" ? "list-disc pl-6 space-y-0 leading-[2]" : undefined}>{block.items.filter(Boolean).map((item, index) => <li key={`${block.id}-${index}`}>{linkedText(item)}</li>)}</ul>;
        if (block.type === "ordered_list") return <ol key={block.id} className={variant === "contract" ? "list-decimal pl-6 space-y-0 leading-[2]" : undefined}>{block.items.filter(Boolean).map((item, index) => <li key={`${block.id}-${index}`}>{linkedText(item)}</li>)}</ol>;
        if (block.type === "image") return <figure key={block.id} className="overflow-hidden rounded-2xl border bg-muted/20">{documentImage(block.url, block.alt, articleSlug)}</figure>;
        if (block.type === "link") return <p key={block.id}><a className="font-medium text-primary underline underline-offset-4" href={block.url} target="_blank" rel="noopener noreferrer">{block.label}</a></p>;
        if (block.type === "cta" && variant !== "contract") return <div key={block.id} data-kind="buttonLink"><a href={block.url} target="_blank" rel="noopener noreferrer">{block.label}</a></div>;
        if (block.type === "cta") return <p key={block.id} className="py-2 text-center"><a className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-6 font-semibold text-primary-foreground transition-opacity hover:opacity-90" href={block.url} target="_blank" rel="noopener noreferrer">{block.label}</a></p>;
        return null;
      })}
    </div>
  );
}

