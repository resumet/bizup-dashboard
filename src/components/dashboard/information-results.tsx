"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { calendarQuestion, courseQuestion, type InformationHit } from "@/lib/dashboard/information-search";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function useInformationSearch(query: string) {
  const keyword = query.trim();
  const [response, setResponse] = useState<{ keyword: string; results: InformationHit[]; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const enabled = keyword.length <= 150 && Boolean(courseQuestion(keyword) || calendarQuestion(keyword, new Date().toISOString().slice(0,10)));
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/dashboard/information-search?q=" + encodeURIComponent(keyword), { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        const body = await res.json();
        if (!controller.signal.aborted) setResponse({ keyword, results: body.results });
      } catch {
        if (!controller.signal.aborted) setResponse({ keyword, results: [], error: "관련 정보를 불러오지 못했습니다." });
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, keyword, retry]);
  const current = enabled && response?.keyword === keyword ? response : null;
  return { results: current?.results ?? [], error: current?.error, pending: enabled && !current,
    retry: () => { setResponse(null); setRetry(n => n+1); } };
}

export function InformationResults({ search, resultsId, targets, active, highlight, select }: {
  search: ReturnType<typeof useInformationSearch>; resultsId: string; targets: RefObject<(HTMLElement | null)[]>;
  active: number; highlight: (index: number) => void; select?: () => void;
}) {
  if (search.pending) return <p role="status" className="mb-3 text-sm text-muted-foreground">관련 정보를 찾는 중입니다.</p>;
  if (search.error) return <div className="mb-3 text-sm" role="alert">{search.error} <Button size="sm" variant="outline" onClick={search.retry}>다시 시도</Button></div>;
  if (!search.results.length) return null;
  return <section aria-label="관련 정보" className="mb-4 space-y-2">
    {search.results.map((hit,index) => <div key={hit.href + index} className="rounded-lg border p-2">
      <Link href={hit.href} role="option" aria-selected={active === index} id={resultsId + "-item-" + index}
        ref={el => { targets.current[index] = el; }} onMouseEnter={() => highlight(index)} onClick={select}
        className="block rounded px-1 py-0.5 aria-selected:bg-blue-50">
        <span className="block text-sm font-semibold">{hit.title}</span>
        <span className="block text-xs text-muted-foreground">{hit.detail}</span>
      </Link>
      {hit.url && <div className="mt-1 flex items-center gap-2">
        <a className="min-w-0 flex-1 truncate text-sm text-primary underline" href={hit.url} title={hit.url} target="_blank" rel="noopener noreferrer">{hit.url}<ExternalLink className="ml-1 inline size-3" /></a>
        <Button variant="outline" size="sm" onClick={async () => {
          try { await navigator.clipboard.writeText(hit.url!); toast("주소를 복사했습니다."); }
          catch { toast("주소를 복사하지 못했습니다.", { tone: "error" }); }
        }}><Copy />복사</Button>
      </div>}
    </div>)}
  </section>;
}
