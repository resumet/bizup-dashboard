import type { ReactNode } from "react";

type TextBlock = { tag: "p" | "h2" | "h3"; text: string };
type ListBlock = { tag: "ol" | "ul"; items: { number?: number; children: Block[] }[] };
type Block = TextBlock | ListBlock;

function parseBlocks(lines: string[], title: string) {
  const blocks: Block[] = [];
  const lists: { indent: number; list: ListBlock }[] = [];
  let hasSectionTitle = false;
  for (const line of lines) {
    const text = line.trim();
    if (!text) continue;
    const indent = line.length - line.trimStart().length;
    const marker = /^(?:(\d+)\.|[•*-])\s+(.+)$/.exec(text);
    while (lists.length && lists.at(-1)!.indent > indent) lists.pop();
    if (marker) {
      const tag = marker[1] ? "ol" : "ul";
      let current = lists.at(-1);
      if (current?.indent === indent && current.list.tag !== tag) {
        lists.pop();
        current = lists.at(-1);
      }
      if (!current || current.indent !== indent) {
        const parent = current?.list.items.at(-1)?.children ?? blocks;
        current = { indent, list: { tag, items: [] } };
        parent.push(current.list);
        lists.push(current);
      }
      current.list.items.push({
        number: marker[1] ? Number(marker[1]) : undefined,
        children: [{ tag: "p", text: marker[2] }],
      });
      continue;
    }
    if (lists.at(-1)?.indent === indent) lists.pop();
    const parent = lists.at(-1)?.list.items.at(-1)?.children ?? blocks;
    if (text === title || /^\[[^\]]+\]$/.test(text)) {
      hasSectionTitle = true;
      parent.push({ tag: "h2", text });
    } else if (/^제\s*\d+\s*조\s*\(/.test(text) || text === "부칙") {
      parent.push({ tag: hasSectionTitle ? "h3" : "h2", text });
    } else {
      parent.push({ tag: "p", text });
    }
  }
  return blocks;
}

function inlineText(text: string) {
  return text.split(/(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^\s)]+\))/gi).map((part, index) => {
    const link = /^\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)$/i.exec(part);
    return link ? <a key={index} className="underline" href={link[2]}>{link[1]}</a> : part.replaceAll("\\~", "~");
  });
}

function renderBlocks(blocks: Block[]): ReactNode {
  return blocks.map((block, index) => {
    if ("items" in block) {
      const List = block.tag;
      return <List key={index} className={List === "ol" ? "list-decimal space-y-1 pl-7" : "list-disc space-y-1 pl-7"}>
        {block.items.map((item, i) => <li key={i} value={item.number}>{renderBlocks(item.children)}</li>)}
      </List>;
    }
    const Tag = block.tag;
    return <Tag key={index} className={Tag === "p" ? undefined : "mt-7 text-lg font-semibold"}>{inlineText(block.text)}</Tag>;
  });
}

export function PolicyDocument({ body }: { body: string }) {
  const [title, ...lines] = body.trim().split(/\r?\n/);
  return <article className="space-y-3 break-words text-sm leading-7">
    <h1 className="mb-6 text-2xl font-bold">{title}</h1>
    {renderBlocks(parseBlocks(lines, title))}
  </article>;
}
