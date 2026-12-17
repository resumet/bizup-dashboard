"use client";

import { InformationResults, useInformationSearch } from "@/components/dashboard/information-results";
import { cleanQuestion } from "@/lib/dashboard/information-search";
import { EncoreCourseChip } from "@/components/course-operations/encore-course-chip";
import { isActiveCourseStatus } from "@/lib/course-operations/course-status";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { ArrowRight, BookOpenCheck, CalendarDays, ChevronDown, Search, X } from "lucide-react";

import { DashboardCourseOptions } from "@/components/dashboard/dashboard-course-options";
import { useMenuData } from "@/components/layout/menu-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  filterDashboardCourses,
  filterDashboardMenus,
} from "@/lib/dashboard/menu-search";
import type { CalendarSearchResult } from "@/lib/shared-calendar/types";
import { NoteSearchResults, useNoteSearch } from "@/components/notes/note-search";

const MENU_CHIP_COLORS = [
  "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100",
  "border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100",
  "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
  "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100",
  "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100",
  "border-cyan-200 bg-cyan-50 text-cyan-800 hover:bg-cyan-100",
] as const;

export function GlobalDashboardSearch() {
  const inputId = useId();
  const resultsId = useId();
  const pathname = usePathname();
  const previousPathname = useRef(pathname);
  const root = useRef<HTMLDivElement>(null);
  const resultsPanel = useRef<HTMLDivElement>(null);
  const searchTargets = useRef<Array<HTMLElement | null>>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const { search } = useMenuData();
  const [calendarResults, setCalendarResults] = useState<CalendarSearchResult[]>([]);
  const [calendarPending, setCalendarPending] = useState(false);
  const deferred = useDeferredValue(query);
  const hasQuery = Boolean(query.trim());
  const information = useInformationSearch(open ? query : "");
  const informationCount = information.results.length;
  const menus = filterDashboardMenus(cleanQuestion(deferred), search.data?.customKeywords).slice(0, 6);
  const courses = filterDashboardCourses(search.data?.courses ?? [], deferred).slice(0, 6);
  const calendarItems = hasQuery ? calendarResults.slice(0, 4) : [];
  const noteResult = useNoteSearch(open && hasQuery ? deferred : "");
  const noteOffset = informationCount + menus.length + courses.length + calendarItems.length;
  const resultCount = informationCount + menus.length + (hasQuery ? courses.length + calendarItems.length + noteResult.notes.length : 0);

  function moveActiveIndex(direction: 1 | -1) {
    if (!resultCount) return;
    setActiveIndex((current) => {
      if (current < 0) return direction === 1 ? 0 : resultCount - 1;
      return (current + direction + resultCount) % resultCount;
    });
  }

  function activateCurrentResult() {
    const target = searchTargets.current[activeIndex];
    if (!target) return;
    target.focus();
    target.click();
  }

  function openSearch() {
    setOpen(true);
    void search.load();
  }

  useEffect(() => {
    if (previousPathname.current === pathname) return;
    previousPathname.current = pathname;
    const timer = window.setTimeout(() => setOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    const closeOutside = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node) || root.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"]')) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, []);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const panel = resultsPanel.current;
    const target = searchTargets.current[activeIndex];
    if (!panel || !target) return;

    const panelBounds = panel.getBoundingClientRect();
    const targetBounds = target.getBoundingClientRect();
    const padding = 12;
    if (targetBounds.top < panelBounds.top + padding) {
      panel.scrollBy({ top: targetBounds.top - panelBounds.top - padding, behavior: "smooth" });
    } else if (targetBounds.bottom > panelBounds.bottom - padding) {
      panel.scrollBy({ top: targetBounds.bottom - panelBounds.bottom + padding, behavior: "smooth" });
    }
  }, [activeIndex, open]);

  useEffect(() => {
    const keyword = deferred.trim();
    if (!open || !keyword) {
      return;
    }
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marks this effect's asynchronous request as pending.
    setCalendarPending(true);
    void fetch(`/api/shared-calendar/search?q=${encodeURIComponent(keyword)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<{ results?: CalendarSearchResult[] }>;
      })
      .then((body) => setCalendarResults(body.results ?? []))
      .catch(() => {
        if (!controller.signal.aborted) setCalendarResults([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCalendarPending(false);
      });
    return () => controller.abort();
  }, [deferred, open]);

  return (
    <div ref={root} className="relative w-full max-w-xl">
      <label htmlFor={inputId} className="sr-only">메뉴 또는 강사 검색</label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <Input
          id={inputId} type="search" role="combobox" aria-expanded={open}
          aria-controls={open ? resultsId : undefined}
          aria-activedescendant={open && activeIndex >= 0 ? `${resultsId}-item-${activeIndex}` : undefined}
          className="h-9 border-slate-200 bg-slate-50 pl-9 pr-9" placeholder="강의, 강사, 링크, 일정 등 검색"
          value={query} autoComplete="off"
          onFocus={() => { openSearch(); if (activeIndex < 0) setActiveIndex(0); }}
          onClick={() => { if (!open) openSearch(); }}
          onChange={(event) => { setQuery(event.target.value); if (!open) openSearch(); setActiveIndex(0); }}
          onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); setOpen(false); setActiveIndex(-1); }
            else if (["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(event.key)) {
              event.preventDefault();
              if (!open) openSearch();
              moveActiveIndex(event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1);
            } else if (event.key === "Enter" && open && activeIndex >= 0) {
              event.preventDefault();
              if (!information.pending && !event.nativeEvent.isComposing) activateCurrentResult();
            }
          }}
        />
        {query ? <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-1 -translate-y-1/2" aria-label="검색어 지우기" onClick={() => setQuery("")}><X /></Button> : null}
      </div>
      {open ? (
        <div ref={resultsPanel} id={resultsId} role="listbox" className="absolute top-[calc(100%+0.5rem)] z-50 max-h-[min(32rem,calc(100dvh-5rem))] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
        <InformationResults search={information} resultsId={resultsId} targets={searchTargets} active={activeIndex} highlight={setActiveIndex} select={() => setOpen(false)} />
          <section>
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-500">{hasQuery ? "추천 메뉴" : "자주 찾는 메뉴"}</p>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="검색 패널 닫기" onClick={() => setOpen(false)}><X /></Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {menus.map((menu, menuIndex) => { const index = informationCount + menuIndex; return <Button key={menu.href} variant="outline" size="sm" className={`${MENU_CHIP_COLORS[index % MENU_CHIP_COLORS.length]} ${activeIndex === index ? "ring-2 ring-slate-900 ring-offset-1" : ""}`} asChild><Link id={`${resultsId}-item-${index}`} ref={(node) => { searchTargets.current[index] = node; }} role="option" aria-selected={activeIndex === index} href={menu.href} onMouseEnter={() => setActiveIndex(index)} onClick={() => setOpen(false)}>{menu.label}<ArrowRight className="size-3.5" /></Link></Button>; })}
            </div>
          </section>
          {search.status === "loading" && <p role="status" className="mt-3 text-sm text-muted-foreground">검색 목록을 불러오는 중입니다.</p>}
          {search.status === "error" && <div className="mt-3 flex items-center gap-2 text-sm">
            <span role="alert">검색 목록을 불러오지 못했습니다.</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void search.load()}>다시 시도</Button>
          </div>}
          {hasQuery && courses.length ? <section className="mt-4 border-t pt-3"><p className="mb-3 text-xs font-semibold tracking-wide text-slate-500">강사·강의 추천</p><div className="space-y-2">{courses.map((course, courseIndex) => { const index = informationCount + menus.length + courseIndex; return <DropdownMenu key={course.id}><DropdownMenuTrigger asChild><button id={`${resultsId}-item-${index}`} ref={(node) => { searchTargets.current[index] = node; }} role="option" aria-selected={activeIndex === index} type="button" aria-label={`${course.name} 이동 메뉴 열기`} onMouseEnter={() => setActiveIndex(index)} className={`group flex w-full items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 data-[state=open]:border-blue-300 data-[state=open]:bg-blue-50/60 ${activeIndex === index ? "border-slate-900 ring-2 ring-slate-900 ring-offset-1" : ""}`}><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><BookOpenCheck className="size-4" aria-hidden="true" /></span><span className="min-w-0 flex-1"><span className="flex min-w-0 items-center gap-2"><span className="min-w-0 truncate text-sm font-semibold text-slate-900 group-hover:text-blue-700 group-data-[state=open]:text-blue-700"><EncoreCourseChip status={course.status} />{course.name}</span><Badge variant="secondary" className={isActiveCourseStatus(course.status) ? "shrink-0 bg-blue-50 text-blue-700" : "shrink-0 bg-slate-100 text-slate-600"}>{course.status === "preparing" ? "준비중" : isActiveCourseStatus(course.status) ? "진행중" : "종료"}</Badge></span><span className="mt-0.5 block text-xs text-muted-foreground">{course.instructor || "강사 미정"} · {course.cohort || "기수 미정"} · {course.webinarDate}</span></span><ChevronDown className="mt-1 size-4 shrink-0 text-slate-400 transition-transform group-data-[state=open]:rotate-180 group-data-[state=open]:text-blue-600" aria-hidden="true" /></button></DropdownMenuTrigger><DashboardCourseOptions courseId={course.id} /></DropdownMenu>; })}</div></section> : null}
          {hasQuery && (calendarPending || calendarItems.length) ? <section className="mt-4 border-t pt-3"><p className="mb-2 text-xs font-semibold text-slate-500">공용 캘린더 일정</p>{calendarPending ? <p className="text-sm text-muted-foreground">일정을 검색하는 중입니다.</p> : <div className="space-y-2">{calendarItems.map((event, calendarIndex) => { const index = informationCount + menus.length + courses.length + calendarIndex; return <Link id={`${resultsId}-item-${index}`} ref={(node) => { searchTargets.current[index] = node; }} role="option" aria-selected={activeIndex === index} key={`${event.source}:${event.id}`} href={`/calendar?date=${encodeURIComponent(event.event_date)}`} onMouseEnter={() => setActiveIndex(index)} onClick={() => setOpen(false)} className={`flex items-center gap-2 rounded-lg border p-2 hover:bg-slate-50 ${activeIndex === index ? "border-slate-900 ring-2 ring-slate-900 ring-offset-1" : ""}`}><CalendarDays className="size-4 shrink-0 text-violet-600" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{event.title}</span><span className="block truncate text-xs text-muted-foreground">{event.event_date} · {event.time_label}</span></span></Link>; })}</div>}</section> : null}
          <NoteSearchResults result={noteResult} offset={noteOffset} resultsId={resultsId} targets={searchTargets} active={activeIndex} highlight={setActiveIndex} select={() => setOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}
