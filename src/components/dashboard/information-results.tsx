"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { BarChart3, BookOpen, CalendarDays, ContactRound, FileText, ChevronDown, GraduationCap, Link2, ListChecks, Package, ReceiptText, Users } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DashboardCourseOptions } from "@/components/dashboard/dashboard-course-options";
import { EncoreCourseChip } from "@/components/course-operations/encore-course-chip";
import type { DashboardCourseSearchItem } from "@/lib/dashboard/menu-search";
import { searchLabels, type SearchHit, type SearchType } from "@/lib/search/model";
import { Button } from "@/components/ui/button";

const icons = { schedule: CalendarDays, course: BookOpen, student: Users, document: FileText, teacher: GraduationCap, course_info: ListChecks, link: Link2, contact: ContactRound, ad: BarChart3, ledger: ReceiptText, supply: Package };
const allTypes = Object.keys(searchLabels) as SearchType[];

export function useInformationSearch(query: string) {
  const keyword = query.trim();
  const [type, setType] = useState<SearchType | "all">("all");
  const [recent, setRecent] = useState<string[]>([]);
  const [response, setResponse] = useState<{ key: string; results: SearchHit[]; commonLinksUnavailable?: boolean; ledgerUnavailable?: boolean; supplyUnavailable?: boolean; degraded?: boolean; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([keyword, type, retry]);
  useEffect(() => {
    if (!keyword || keyword.length > 150) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/search", {
          method: "POST", signal: controller.signal, cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ q: keyword, ...(type !== "all" && { types: [type] }) }),
        });
        if (!res.ok) throw new Error();
        const body: { results: SearchHit[]; commonLinksUnavailable?: boolean; ledgerUnavailable?: boolean; supplyUnavailable?: boolean; degraded?: boolean } = await res.json();
        if (!controller.signal.aborted) setResponse({ key, results: body.results, degraded: body.degraded === true, commonLinksUnavailable: body.commonLinksUnavailable === true, ledgerUnavailable: body.ledgerUnavailable === true, supplyUnavailable: body.supplyUnavailable === true });
      } catch {
        if (!controller.signal.aborted) setResponse({ key, results: [], error: "검색 결과를 불러오지 못했습니다." });
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, keyword, type]);
  const current = response?.key === key ? response : null;
  const results = current?.results ?? [];
  const groups = [...new Set(results.map(hit => hit.source_type))].map(group => ({
    type: group, items: results.filter(hit => hit.source_type === group),
  }));
  return { keyword, type, setType, recent, groups, results, commonLinksUnavailable: current?.commonLinksUnavailable, ledgerUnavailable: current?.ledgerUnavailable, supplyUnavailable: current?.supplyUnavailable, degraded: current?.degraded, error: keyword.length > 150 ? "검색어는 150자까지 입력해 주세요." : current?.error,
    pending: Boolean(keyword && keyword.length <= 150 && !current), retry: () => setRetry(n => n + 1),
    remember: () => setRecent(items => [keyword, ...items.filter(item => item !== keyword)].slice(0, 5)) };
}

export function InformationResults({ search, resultsId, targets, active, highlight, select, changeQuery, courses }: {
  courses?: DashboardCourseSearchItem[];
  search: ReturnType<typeof useInformationSearch>; resultsId: string; targets: RefObject<(HTMLElement | null)[]>;
  active: number; highlight: (index: number) => void; select?: () => void; changeQuery: (value: string) => void;
}) {
  if (!search.keyword) return search.recent.length > 0 && <section aria-label="최근 검색어" className="mb-3 flex flex-wrap gap-2">
    <span className="text-xs text-muted-foreground">최근 검색어</span>{search.recent.map(q => <button key={q} onClick={() => changeQuery(q)} className="text-xs underline">{q}</button>)}
  </section>;
  return <div className="mb-4">
    <div role="group" aria-label="검색 종류" className="mb-3 flex flex-wrap gap-1">
      {(["all", ...allTypes] as const).map(t => <button key={t} type="button" aria-pressed={t === search.type}
        onClick={() => { search.setType(t); highlight(0); }} className="rounded-full border px-2.5 py-1 text-xs aria-pressed:bg-slate-900 aria-pressed:text-white">
        {t === "all" ? "전체" : searchLabels[t]}</button>)}
    </div>
    {search.pending ? <p role="status" className="text-sm text-muted-foreground">검색 중입니다.</p> :
      search.error ? <div role="alert" className="text-sm">{search.error} <Button size="sm" variant="outline" onClick={search.retry}>다시 시도</Button></div> :
      !search.results.length && !search.commonLinksUnavailable && !search.ledgerUnavailable && !search.supplyUnavailable ? <p className="text-sm text-muted-foreground">일치하는 자료가 없습니다.</p> : null}
    {search.commonLinksUnavailable && <p role="status" className="text-sm">공통 링크를 불러오지 못했습니다. <Button size="sm" variant="outline" onClick={search.retry}>다시 시도</Button></p>}
    {search.ledgerUnavailable && <p role="status" className="text-sm">입출금 장부를 불러오지 못했습니다. <Button size="sm" variant="outline" onClick={search.retry}>다시 시도</Button></p>}
    {search.supplyUnavailable && <p role="status" className="text-sm">비품 신청을 불러오지 못했습니다. <Button size="sm" variant="outline" onClick={search.retry}>다시 시도</Button></p>}
    {search.degraded && <p role="status" className="text-xs text-muted-foreground">의미 검색 연결이 지연되어 키워드 검색 결과를 표시합니다.</p>}
    {search.groups.map((group, groupIndex) => {
      const start = search.groups.slice(0, groupIndex).reduce((count, previous) => count + previous.items.length, 0);
      const Icon = icons[group.type];
      return <section key={group.type} aria-label={searchLabels[group.type]} className="mb-3 space-y-1">
        <h3 className="text-xs font-semibold text-slate-500">{group.type === "course" ? "강사·강의 추천" : searchLabels[group.type]}</h3>
        {group.items.map((hit,i) => {
          if (hit.source_type === "course" && hit.url === `/services/course-operations/${hit.source_id}`) {
            const course = courses?.find(row => row.id === hit.source_id);
            return <DropdownMenu key={hit.source_id}>
              <DropdownMenuTrigger asChild><button type="button" role="option" aria-selected={active === start+i}
                id={resultsId + "-item-" + (start+i)} ref={el => { targets.current[start+i] = el; }}
                aria-label={hit.title + " 이동 메뉴 열기"} onMouseEnter={() => highlight(start+i)} onClick={search.remember}
                className="flex w-full items-center gap-3 rounded-xl border p-3 text-left hover:bg-blue-50 aria-selected:bg-blue-50">
                <BookOpen className="size-4 shrink-0 text-blue-600" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">
                  {course && <EncoreCourseChip status={course.status} />}{hit.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{hit.snippet}{course && " · " + course.webinarDate}</span></span>
                <ChevronDown className="size-4 shrink-0" />
              </button></DropdownMenuTrigger><DashboardCourseOptions courseId={hit.source_id} />
            </DropdownMenu>;
          }
          return <Link key={hit.source_id} href={hit.url} prefetch={false}
          role="option" aria-selected={active === start+i} id={resultsId + "-item-" + (start+i)}
          ref={el => { targets.current[start+i] = el; }} onMouseEnter={() => highlight(start+i)}
          onClick={() => { search.remember(); select?.(); }} className="flex items-center gap-2 rounded-lg border p-2 aria-selected:bg-blue-50">
          <Icon className="size-4 shrink-0 text-slate-500" /><span className="min-w-0"><span className="block truncate text-sm font-semibold">{hit.title}</span>
          <span className="block truncate text-xs text-muted-foreground">{hit.snippet}</span></span>
        </Link>;
        })}
      </section>;
    })}
  </div>;
}
