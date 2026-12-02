"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { StickyNote } from "lucide-react";
import type { NoteSummary } from "@/lib/notes/model";

export function useNoteSearch(query: string) {
  const keyword = query.trim();
  const [result, setResult] = useState<{ keyword: string; notes: NoteSummary[]; error?: boolean }>({ keyword: "", notes: [] });
  useEffect(() => {
    if (!keyword) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/notes?q=${encodeURIComponent(keyword)}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const { notes } = await response.json();
        if (!controller.signal.aborted) setResult({ keyword, notes });
      } catch {
        if (!controller.signal.aborted) setResult({ keyword, notes: [], error: true });
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [keyword]);
  return result.keyword === keyword ? result : { keyword, notes: [] };
}

export function NoteSearchResults({ result, offset, resultsId, targets, active, highlight, select }: {
  result: ReturnType<typeof useNoteSearch>; offset: number; resultsId: string; targets: RefObject<(HTMLElement | null)[]>;
  active: number; highlight: (index: number) => void; select?: () => void;
}) {
  if (!result.keyword || (!result.notes.length && !result.error)) return null;
  return <section className="mt-4 border-t pt-3">
    <p className="mb-2 text-xs font-semibold text-muted-foreground">메모</p>
    {result.error && <p className="text-sm text-destructive">메모를 검색하지 못했습니다.</p>}
    <div className="space-y-2">{result.notes.map((note, i) => {
      const index = offset + i;
      return <Link key={note.id} id={`${resultsId}-item-${index}`} ref={(el) => { targets.current[index] = el; }}
        role="option" aria-selected={active === index} href={`/services/tools/notes/${note.id}`}
        onMouseEnter={() => highlight(index)} onClick={select}
        className={`flex items-center gap-2 rounded-lg border p-2 hover:bg-muted/50 ${active === index ? "ring-2 ring-slate-900" : ""}`}>
        <StickyNote className="size-4 shrink-0 text-amber-700" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{note.summary}</span>
        <span className="block text-xs text-muted-foreground">{note.author_name}</span></span>
      </Link>;
    })}</div>
  </section>;
}
