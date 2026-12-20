"use client";

import { InformationResults, useInformationSearch } from "@/components/dashboard/information-results";
import { cleanQuestion } from "@/lib/dashboard/information-search";
import Link from "next/link";
import { toolLinkProps } from "@/lib/tools/hub";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { filterDashboardMenus, type DashboardCourseSearchItem, type DashboardMenuCustomKeywords } from "@/lib/dashboard/menu-search";

const MENU_CHIP_COLORS = [
  "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 hover:text-sky-950",
  "border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100 hover:text-violet-950",
  "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:text-emerald-950",
  "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 hover:text-amber-950",
  "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 hover:text-rose-950",
  "border-cyan-200 bg-cyan-50 text-cyan-800 hover:bg-cyan-100 hover:text-cyan-950",
  "border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 hover:text-indigo-950",
  "border-lime-200 bg-lime-50 text-lime-900 hover:bg-lime-100 hover:text-lime-950",
] as const;

export function DashboardMenuSearch({
  courses,
  customKeywords,
}: {
  courses: DashboardCourseSearchItem[];
  customKeywords: DashboardMenuCustomKeywords;
}) {
  const inputId = useId();
  const resultsId = useId();
  const resultsPanel = useRef<HTMLDivElement>(null);
  const searchTargets = useRef<Array<HTMLElement | null>>([]);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const deferredQuery = useDeferredValue(query);
  const information = useInformationSearch(query);
  const informationCount = information.results.length;
  const hasQuery = Boolean(query.trim());
  const menus = hasQuery && information.type !== "all" ? [] : filterDashboardMenus(cleanQuestion(deferredQuery), customKeywords).slice(0, 8);
  const resultCount = informationCount + menus.length;

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[data-dashboard-search="header"]')) return;
      event.preventDefault();
      document.getElementById(inputId)?.focus();
    };
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, [inputId]);

  function updateQuery(value: string) {
    setQuery(value);
    setActiveIndex(0);

  }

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

  useEffect(() => {
    if (activeIndex < 0) return;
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
  }, [activeIndex]);


  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="메뉴 및 강사 검색">
      <label htmlFor={inputId} className="sr-only">메뉴 또는 강사 검색</label>
      <div className="relative">
        <Search className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <Input
          id={inputId}
          type="search"
          className="h-12 border-slate-200 bg-slate-50 pr-12 pl-11 text-base md:text-base"
          value={query}
          role="combobox"
          aria-expanded="true"
          aria-controls={resultsId}
          aria-activedescendant={activeIndex >= 0 ? `${resultsId}-item-${activeIndex}` : undefined}
          onFocus={() => { if (activeIndex < 0) setActiveIndex(0); }}
          onChange={(event) => updateQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              updateQuery("");
            } else if (event.key === "ArrowDown" || event.key === "ArrowRight") {
              event.preventDefault();
              moveActiveIndex(1);
            } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
              event.preventDefault();
              moveActiveIndex(-1);
            } else if (event.key === "Enter" && activeIndex >= 0) {
              event.preventDefault();
              if (!information.pending && !event.nativeEvent.isComposing) activateCurrentResult();
            }
          }}
          placeholder="강의, 강사, 링크, 일정 등 검색"
          autoComplete="off"
        />
        {query ? <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-2 -translate-y-1/2" aria-label="검색어 지우기" onClick={() => updateQuery("")}><X /></Button> : null}
      </div>

      <div ref={resultsPanel} id={resultsId} role="listbox" className="mt-4 max-h-[min(32rem,calc(100dvh-10rem))] overflow-y-auto pr-1" aria-live="polite">
        <InformationResults courses={courses} changeQuery={updateQuery} search={information} resultsId={resultsId} targets={searchTargets} active={activeIndex} highlight={setActiveIndex} />
        <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500">{hasQuery ? "추천 메뉴" : "자주 찾는 메뉴"}</p>
        {menus.length ? <div className="flex flex-wrap gap-2">
          {menus.map((menu, menuIndex) => { const index = informationCount + menuIndex; return <Button key={menu.href} variant="outline" size="sm" className={`h-auto min-h-9 ${MENU_CHIP_COLORS[index % MENU_CHIP_COLORS.length]} ${activeIndex === index ? "ring-2 ring-slate-900 ring-offset-1" : ""}`} asChild>
            <Link id={`${resultsId}-item-${index}`} ref={(node) => { searchTargets.current[index] = node; }} role="option" aria-selected={activeIndex === index} href={menu.href} {...toolLinkProps(menu.href)} onMouseEnter={() => setActiveIndex(index)}><span>{menu.label}</span><ArrowRight className="size-3.5 opacity-60" /></Link>
          </Button>; })}
        </div> : <p className="text-sm text-muted-foreground">일치하는 메뉴가 없습니다.</p>}


      </div>
    </section>
  );
}
