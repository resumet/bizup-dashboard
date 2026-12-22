"use client";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ListPlus, MoreHorizontal, Plus, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalendarEventForm, selectClass } from "./event-form";
import { CalendarBulkForm } from "./bulk-form";
import { filterCalendarEvents, formatCalendarTime, formatLocation, formatTime, monthDays, placementDates, placementRange, placementStart, shiftMonth } from "@/lib/shared-calendar/calendar";
import { koreanHolidaysForDates, type KoreanHolidayMap } from "@/lib/shared-calendar/holidays";
import { webinarsByDate } from "@/lib/shared-calendar/sources";
import type { CalendarCourse, CalendarEvent, CalendarSearchResult, CalendarSourceEvent, CalendarSyncResult, MeetingType } from "@/lib/shared-calendar/types";
import { calendarChipStyle, defaultCalendarColors, meetingTypeColor } from "@/lib/shared-calendar/colors";
import { cn } from "@/lib/utils";
import { ToastNotice } from "@/components/ui/toast";
import { toKoreaDate } from "@/lib/course-operations/schedule";

function applyCalendarChanges<T extends { id: string }>(current: T[], removed: string[], updated: T[]) {
  const byId = new Map(current.map((row) => [row.id, row]));
  for (const id of removed) byId.delete(id);
  for (const row of updated) byId.set(row.id, row);
  return Array.from(byId.values());
}

export function SharedCalendar({ today, initialDate = today, initialDetail = null, initialCursor, currentUserId, initialEvents, initialSources = [], initialSourcesWarning = "", initialTypes, courses, initialError, initialCourseId, isAdmin = false }: {
  initialDetail?: CalendarSearchResult | null;
  today: string; initialDate?: string; initialCursor: string | null; currentUserId: string; initialEvents: CalendarEvent[]; initialSources?: CalendarSourceEvent[]; initialSourcesWarning?: string; initialTypes: MeetingType[]; courses: CalendarCourse[]; initialError?: string; initialCourseId?: string; isAdmin?: boolean;
}) {
  const [month, setMonth] = useState(initialDate.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [events, setEvents] = useState(initialEvents);
  const [sources, setSources] = useState(initialSources);
  const [sourcesWarning, setSourcesWarning] = useState(initialSourcesWarning);
  const [previousView, setPreviousView] = useState<{ month: string; selectedDate: string } | null>(null);
  const placement = previousView !== null;
  const [showLeaves, setShowLeaves] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState(() => initialCourseId && courses.some((course) => (course.status === "ongoing" || course.status === "encore" || course.status === "preparing") && course.id === initialCourseId) ? initialCourseId : "");
  const [types, setTypes] = useState(initialTypes);
  const webinarType = types.find((type) => type.code === "webinar");
  const webinarColor = webinarType ? meetingTypeColor(webinarType) : defaultCalendarColors.webinar;
  const [filter, setFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<CalendarSearchResult[] | null>(null);
  const [searchPending, setSearchPending] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [pendingSearchResult, setPendingSearchResult] = useState<CalendarSearchResult | null>(null);
  const [details, setDetails] = useState<CalendarSearchResult | null>(initialDetail);
  const [editor, setEditor] = useState<{ event: CalendarEvent | null; date: string } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [error, setError] = useState(initialError ?? "");
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null);
  const [moveError, setMoveError] = useState("");
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const loadedView = useRef<{ month: string; showLeaves: boolean; cursor: string | null; reload: number } | null>({
    month: initialDate.slice(0, 7), showLeaves: false, cursor: initialCursor, reload: 0,
  });
  const mutation = useRef(0);
  const noticeId = useRef(0);
  const dragging = useRef<CalendarEvent | null>(null);
  const movePending = useRef(false);
  const [moving, setMoving] = useState(false);
  const [dropDate, setDropDate] = useState<string | null>(null);
  const [holidayData, setHolidayData] = useState<{ days: string[]; dates: KoreanHolidayMap | null } | null>(null);
  const holidays = holidayData?.dates ?? {};
  const days = useMemo(() => monthDays(month), [month]);

  function showNotice(message: string) {
    setNotice({ id: ++noticeId.current, message });
  }

  useEffect(() => {
    let active = true;
    void koreanHolidaysForDates([...days, ...[0,1,2,3].flatMap(i => monthDays(shiftMonth(today.slice(0,7),i)))])
      .then((nextHolidays) => { if (active) setHolidayData({ days, dates: nextHolidays }); })
      .catch(() => { if (active) setHolidayData({ days, dates: null }); });
    return () => { active = false; };
  }, [days, today]);

  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;
    function currentView() {
      const view = loadedView.current;
      return view?.month === month && view.showLeaves === showLeaves ? view : null;
    }
    async function refresh() {
      if (controller || movePending.current) return;
      controller = new AbortController();
      const requestedMutation = mutation.current;
      const range = monthDays(month);
      const bounds = placement ? placementRange(range) : { from: range[0], to: range[41] };
      const params = new URLSearchParams({ ...bounds, includeLeaves: String(showLeaves && !placement) });
      const cursor = currentView()?.cursor;
      if (cursor) params.set("since", cursor);
      try {
        const response = await fetch(`/api/shared-calendar?${params}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!active || requestedMutation !== mutation.current) return;
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            loadedView.current = null;
            setEvents([]); setTypes([]); setSources([]); setSourcesWarning("");
            setEditor(null); setBulkOpen(false); setDetails(null); setSearchResults(null); setPendingSearchResult(null);
          }
          throw new Error(data.message || "일정을 불러오지 못했습니다.");
        }
        const body: CalendarSyncResult = data;
        if (body.kind === "delta") {
          if (body.removedEventIds.length || body.events.length || body.meetingTypes) {
            const typesById = new Map(body.meetingTypes?.map((type) => [type.id, type]));
            setEvents((current) => {
              const next = applyCalendarChanges(current, body.removedEventIds, body.events);
              if (!typesById.size) return next;
              return next.map((event) => {
                const type = typesById.get(event.meeting_type_id);
                return type ? { ...event, meeting_type: type } : event;
              });
            });
          }
          if (body.removedSourceIds.length || body.sources.length || body.replaceLeaves) {
            setSources((current) => applyCalendarChanges(
              body.replaceLeaves ? current.filter((event) => event.source !== "leave") : current,
              body.removedSourceIds, body.sources,
            ));
          }
          if (body.meetingTypes) setTypes(body.meetingTypes);
          if (body.sourcesWarning !== undefined) setSourcesWarning(body.sourcesWarning);
        } else {
          setEvents(body.events);
          setTypes(body.meetingTypes);
          setSources(body.sources);
          setSourcesWarning(body.sourcesWarning);
        }
        loadedView.current = { month, showLeaves, cursor: body.cursor, reload };
        setError("");
      } catch (failure) {
        if (active && requestedMutation === mutation.current && !(failure instanceof Error && failure.name === "AbortError")) setError(failure instanceof Error ? failure.message : "일정을 불러오지 못했습니다.");
      } finally {
        controller = undefined;
        if (active && requestedMutation === mutation.current) setLoading(false);
      }
    }
    if (currentView()?.reload !== reload) void refresh();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = window.setInterval(onVisible, 30000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false; controller?.abort(); window.clearInterval(timer);
      window.removeEventListener("focus", onVisible); document.removeEventListener("visibilitychange", onVisible);
    };
  }, [month, reload, showLeaves, placement]);

  useEffect(() => {
    if (!pendingSearchResult || loading || month !== pendingSearchResult.event_date.slice(0, 7)) return;
    queueMicrotask(() => { setDetails(pendingSearchResult); setPendingSearchResult(null); });
  }, [loading, month, pendingSearchResult]);

  function selectMonth(next: string) {
    if (next === month) return;
    mutation.current += 1;
    loadedView.current = null;
    setMonth(next); setEvents([]); setSources([]); setLoading(true);
  }

  function moveMonth(offset: number) {
    const next = shiftMonth(month, offset);
    if (next < "2000-01" || next > "2100-12") return;
    selectMonth(next); setSelectedDate(`${next}-01`); setNotice(null);
  }

  function togglePlacement() {
    mutation.current += 1;
    loadedView.current = null;
    setLoading(true);
    setSearchResults(null);
    setSearchError("");
    setSearchQuery("");
    if (previousView) {
      selectMonth(previousView.month);
      setSelectedDate(previousView.selectedDate);
      setPreviousView(null);
    } else {
      setPreviousView({ month, selectedDate });
      const firstMonth = placementStart(today).slice(0, 7);
      if (month < firstMonth) selectMonth(firstMonth);
    }
  }

  function addOnDate(date: string) {
    if (placement) { setSelectedDate(date); return; }
    if (!types.length || loading || movePending.current) return;
    setSelectedDate(date); setNotice(null); setEditor({ event: null, date });
  }

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchQuery.trim();
    if (!query) { setSearchResults(null); setSearchError(""); return; }
    setSearchPending(true); setSearchError(""); setSearchResults([]);
    try {
      const response = await fetch("/api/shared-calendar/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: query }), cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "검색 결과를 불러오지 못했습니다.");
      setSearchResults(body.results ?? []);
    } catch (failure) { setSearchError(failure instanceof Error ? failure.message : "검색 결과를 불러오지 못했습니다."); }
    finally { setSearchPending(false); }
  }

  function selectSearchResult(result: CalendarSearchResult) {
    setSearchResults(null); setSearchQuery(""); setSearchError(""); setPendingSearchResult(result);
    setSelectedDate(result.event_date); selectMonth(result.event_date.slice(0, 7));
  }

  async function dropOnDate(date: string) {
    const event = dragging.current;
    dragging.current = null; setDropDate(null);
    if (!event || event.event_date === date || movePending.current) return;
    movePending.current = true; setMoving(true); setNotice(null); setMoveError("");
    // Invalidate any in-flight refresh before starting and after finishing a move.
    mutation.current += 1;
    try {
      const response = await fetch(`/api/shared-calendar/${event.id}/move`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventDate: date, version: event.version }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "일정 날짜를 변경하지 못했습니다.");
      const moved = body.event as CalendarEvent;
      setEvents((current) => [...current.filter((item) => item.id !== event.id), moved].sort((a, b) => a.start_minutes - b.start_minutes));
      setSelectedDate(date); selectMonth(date.slice(0, 7)); setError(""); showNotice("일정 날짜를 변경했습니다.");
    } catch (failure) { setMoveError(failure instanceof Error ? failure.message : "일정 날짜를 변경하지 못했습니다."); }
    finally { mutation.current += 1; movePending.current = false; setMoving(false); setReload((value) => value + 1); }
  }
  const visible = placement
    ? events.filter(event => event.meeting_type.code === "webinar")
    : filterCalendarEvents(events, { meetingTypeId: filter, onlyMine, currentUserId });
  // Linked source events have no calendar participants; their toggles stay independent.
  const visibleSources = sources.filter((event) => {
    if (placement) return event.source === "webinar";
    if (event.source === "webinar") return !filter || types.find((type) => type.id === filter)?.code === "webinar";
    if (event.source === "external_marketing_creative") return !filter;
    return showLeaves && !filter;
  });
  const selectableCourses = courses.filter((course) => course.status === "ongoing" || course.status === "encore" || course.status === "preparing");
  const selectedCourse = placement ? null : selectableCourses.find((course) => course.id === selectedCourseId) ?? null;
  const related = (courseId: string | null | undefined) => placement || !selectedCourseId || courseId === selectedCourseId;
  const byDay = new Map<string, (CalendarEvent | CalendarSourceEvent)[]>();
  for (const event of [...visible, ...visibleSources]) { const list = byDay.get(event.event_date) ?? []; list.push(event); byDay.set(event.event_date, list); }
  for (const list of byDay.values()) list.sort((a, b) => a.start_minutes - b.start_minutes || a.id.localeCompare(b.id));
  const available = placement && holidayData?.days === days && holidayData.dates && !loading && !error && !sourcesWarning
    ? placementDates(days, today, [...byDay.keys()], holidays) : null;
  const dayOffset = (date: string) => {
    if (!selectedCourse?.free_webinar_at) return null;
    const webinar = new Date(`${toKoreaDate(selectedCourse.free_webinar_at)}T00:00:00Z`);
    return Math.round((new Date(`${date}T00:00:00Z`).getTime() - webinar.getTime()) / 86400000);
  };
  const importantForDay = (date: string) => {
    const seen = new Set<string>();
    return (selectedCourse?.wbsImportantDates ?? []).filter((item) => {
      if (item.date !== date || seen.has(item.title)) return false;
      seen.add(item.title);
      return true;
    });
  };
  return <><div className="flex min-h-0 flex-1 flex-col gap-2">
    <div data-calendar-toolbar className="flex shrink-0 flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon-sm" aria-label="이전 달" onClick={() => moveMonth(-1)}><ChevronLeft /></Button>
        <h2 className="min-w-32 text-center text-lg font-semibold">{Number(month.slice(0, 4))}년 {Number(month.slice(5))}월</h2>
        <Button variant="outline" size="icon-sm" aria-label="다음 달" onClick={() => moveMonth(1)}><ChevronRight /></Button>
        <Button variant="ghost" size="sm" onClick={() => { selectMonth(today.slice(0, 7)); setSelectedDate(today); }}>오늘</Button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:flex-1 sm:justify-end">
        {placement ? <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
          {loading || holidayData?.days !== days ? "일정 확인 중…" : available ? "배치 가능 · 주말·공휴일 제외, 오늘부터 40일 이상, 앞뒤 웨비나와 7일 이상" : "일정을 다시 확인해 주세요."}
        </span> : <>
        <label className="sr-only" htmlFor="calendar-course-filter">강의 선택</label>
        <select id="calendar-course-filter" aria-label="강의 선택" className={cn(selectClass, "min-w-48 max-w-full sm:max-w-72")} value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)}>
          <option value="">전체 강의 일정</option>{selectableCourses.map((course) => <option key={course.id} value={course.id}>{course.name}{course.cohort ? ` · ${course.cohort}` : ""}</option>)}
        </select>
        <form role="search" onSubmit={search} className="flex min-w-[220px] flex-1 items-center gap-1 sm:max-w-sm">
          <label className="sr-only" htmlFor="calendar-search">공용 캘린더 검색</label>
          <Input id="calendar-search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="일정, 강의, 강사 검색" maxLength={100} />
          <Button type="submit" variant="outline" size="icon-sm" aria-label="검색" disabled={searchPending}><Search className={searchPending ? "animate-pulse" : ""} /></Button>
          {searchResults !== null ? <Button type="button" variant="ghost" size="icon-sm" aria-label="검색 닫기" onClick={() => { setSearchResults(null); setSearchQuery(""); setSearchError(""); }}><X /></Button> : null}
        </form></>}
        <div role="group" aria-label="일정 관리" className="flex max-w-full shrink-0 flex-nowrap items-center gap-1 overflow-x-auto sm:gap-2">
          {initialCourseId && <CourseHeaderActions courseId={initialCourseId} />}
          <Button variant={placement ? "default" : "outline"} size="sm" aria-pressed={placement} disabled={moving || searchPending} onClick={togglePlacement}>
            <CalendarDays/>강의배치
          </Button>
          {!placement && <>
          <label className="sr-only" htmlFor="calendar-type-filter">회의 종류 필터</label>
          <select id="calendar-type-filter" className={cn(selectClass, "w-[100px] max-w-48 shrink-0 px-2 sm:w-auto sm:px-3")} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">모든 종류</option>{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></>}
          <Button variant="outline" size="icon-sm" className="shrink-0" aria-label="일정 새로고침" disabled={loading} onClick={() => { setLoading(true); setReload((value) => value + 1); }}><RefreshCw className={loading ? "animate-spin" : ""} /></Button>
          {!placement && <Button size="sm" className="shrink-0 whitespace-nowrap px-2 sm:px-3" disabled={!types.length || loading || moving} onClick={() => addOnDate(selectedDate)}><Plus className="hidden sm:block" />일정 등록</Button>}
          <Button type="button" variant="outline" size="icon-sm" className="shrink-0" aria-label="일정 표시 옵션" onClick={() => setOptionsOpen(true)}><MoreHorizontal /></Button>
        </div>
      </div>
    </div>
    {error || moveError || searchError ? <p role="alert" className="shrink-0 rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error || moveError || searchError}</p> : null}
    {sourcesWarning ? <p role="alert" className="shrink-0 rounded-md border border-amber-300 p-3 text-sm text-amber-900">{sourcesWarning}</p> : null}
    {moving ? <p role="status" className="shrink-0 text-sm text-muted-foreground">일정 날짜를 변경하는 중…</p> : null}
    {searchResults !== null ? <CalendarSearchResults results={searchResults} pending={searchPending} onSelect={selectSearchResult} /> : <div className="flex min-h-0 flex-1 flex-col gap-2 lg:flex-row lg:gap-4">
    <CalendarMiniMonths today={today} selectedDate={selectedDate} courses={courses} holidays={holidays} webinarColor={webinarColor} onSelect={date => {
      selectMonth(date.slice(0, 7));
      setSelectedDate(date);
    }} />
    <div data-calendar-grid className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background" aria-busy={loading}>
      <div className="grid shrink-0 grid-cols-7 bg-muted/40">{["일", "월", "화", "수", "목", "금", "토"].map((day, index) => <div key={day} className={cn("border-b py-1 text-center text-sm font-medium", index === 0 && "text-red-600", index === 6 && "text-blue-600")}>{day}</div>)}</div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-[repeat(6,minmax(0,1fr))]">{days.map((date, index) => { const dayEvents = byDay.get(date) ?? []; const holidayNames = holidays[date] ?? []; const eventLineClamp = dayEvents.length >= 3 ? "line-clamp-1" : "line-clamp-3"; const dday = dayOffset(date); const important = placement ? [] : importantForDay(date);
        const restDay = index % 7 === 0 || index % 7 === 6 || holidayNames.length > 0;
        const eligible = available?.has(date);
        return <div key={date} data-calendar-date={date} data-calendar-placement={eligible || undefined} onDoubleClick={() => addOnDate(date)} onDragOver={(e) => { if (dragging.current && !movePending.current) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDropDate(date); } }} onDragLeave={(e) => { if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDropDate((current) => current === date ? null : current); }} onDrop={(e) => { e.preventDefault(); void dropOnDate(date); }} className={cn(
        "flex min-h-0 min-w-0 flex-col border-b border-r p-1 last:border-r-0",
        date.slice(0, 7) !== month && "bg-muted/30",
        restDay && "bg-red-50 dark:bg-red-950/30",
        selectedDate === date && (restDay || eligible ? "ring-1 ring-inset ring-blue-400" : "bg-blue-50/60"),
        date === today && "ring-2 ring-inset ring-blue-500",
        dropDate === date ? "bg-blue-100 ring-2 ring-inset ring-blue-500" : !placement && "hover:bg-[#ffeb3b]",
      )}>
        <div className="flex items-start justify-between gap-1"><button type="button" aria-label={`${date} 일정 보기${holidayNames.length ? `, 공휴일 ${holidayNames.join(", ")}` : ""}`} aria-pressed={selectedDate === date} onClick={(e) => { setSelectedDate(date); if (e.detail === 0) addOnDate(date); }} className={cn("grid size-[24px] shrink-0 place-items-center rounded-full text-sm focus-visible:outline-2 focus-visible:outline-ring", date === today && "bg-primary text-primary-foreground", date !== today && holidayNames.length > 0 && "text-red-600", date.slice(0, 7) !== month && "opacity-50")}>{Number(date.slice(8))}</button>{dday !== null ? <span className={cn("truncate font-semibold text-blue-700", dday === -1 ? "text-xs" : "text-[10px]")}>{dday === 0 ? "D-Day" : dday > 0 ? `D+${dday}` : `D${dday}`}</span> : null}</div>
          {eligible && <span className="self-center px-0.5 text-center text-[10px] font-semibold text-emerald-900 sm:text-xs dark:text-emerald-200">배치 가능</span>}
          {holidayNames.length ? <p data-calendar-holiday title={holidayNames.join(", ")} className="truncate px-1 text-[10px] font-medium text-red-600 sm:px-2 sm:text-xs">{holidayNames.join(", ")}</p> : null}
          {important.length ? <p className="space-y-0 px-1 text-[10px] font-semibold leading-tight text-amber-700" title={important.map((item) => item.title).join(", ")}>{important.slice(0, 4).map((item, index) => <span key={`${item.title}-${index}`} className="block truncate">{item.title}</span>)}</p> : null}
          <div data-calendar-events className="mt-0.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">{dayEvents.map((event) => "source" in event ? <CalendarSourceLink key={event.id} event={event} backgroundColor={event.source === "webinar" ? webinarColor : defaultCalendarColors[event.source]} lineClamp={eventLineClamp} muted={!related(event.course_id)} /> : <button key={event.id} type="button" disabled={moving} draggable={!moving} aria-label={`${event.title} 수정`} title={`${event.meeting_type.name} · ${event.title} · ${formatCalendarTime(event)} · ${formatLocation(event.location_kind, event.location_text)} · 더블클릭으로 수정`} onClick={(e) => { e.stopPropagation(); setSelectedDate(date); if (e.detail === 0) setEditor({ event, date }); }} onDoubleClick={(e) => { e.stopPropagation(); setSelectedDate(date); setEditor({ event, date }); }} onDragStart={(e) => { dragging.current = event; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", event.id); }} onDragEnd={() => { dragging.current = null; setDropDate(null); }} className={cn("block w-full cursor-grab rounded px-1 py-0.5 text-left text-[10px] font-medium whitespace-normal break-words focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing disabled:opacity-50 sm:px-2 sm:text-xs", eventLineClamp, !related(event.course_id) && "opacity-20 grayscale")} style={calendarChipStyle(meetingTypeColor(event.meeting_type))}><span className="hidden sm:inline">{event.time_tbd ? "시간 미정" : formatTime(event.start_minutes)} </span>{event.title}</button>)}</div>
      </div>; })}</div>
    </div>
    </div>}
    <Dialog open={optionsOpen} onOpenChange={setOptionsOpen}><DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>일정 표시 옵션</DialogTitle></DialogHeader><div className="grid gap-3 text-sm">
      {isAdmin && <Button asChild variant="outline"><Link href="/admin/calendar">회의 항목 추가</Link></Button>}
      <Button variant="outline" disabled={!types.length || loading || moving} onClick={() => { setOptionsOpen(false); setBulkOpen(true); }}><ListPlus/>일괄 입력</Button>
      <label className="flex items-center gap-2"><input type="checkbox" disabled={placement} checked={showLeaves} onChange={(e) => { mutation.current += 1; loadedView.current = null; setShowLeaves(e.target.checked); setSources((current) => current.filter((event) => event.source !== "leave")); setSourcesWarning(""); setLoading(true); }} />직원 휴가 표시</label><label className="flex items-center gap-2"><input type="checkbox" disabled={placement} checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />내가 포함된 항목만 표시</label></div><DialogFooter><Button onClick={() => setOptionsOpen(false)}>닫기</Button></DialogFooter></DialogContent></Dialog>
    {bulkOpen ? <CalendarBulkForm year={Number(month.slice(0, 4))} types={types} courses={courses} isAdmin={isAdmin} onClose={() => setBulkOpen(false)} onImported={(added, meetingTypes, count, alreadyImported) => {
      mutation.current += 1; const ids = new Set(added.map((event) => event.id));
      setEvents((current) => [...current.filter((event) => !ids.has(event.id)), ...added].sort((a, b) => a.start_minutes - b.start_minutes));
      setTypes(meetingTypes); setBulkOpen(false); setMoveError(""); showNotice(alreadyImported ? `이미 등록된 ${count.toLocaleString("ko-KR")}개 일정의 결과를 확인했습니다. 중복 추가하지 않았습니다.` : `${count.toLocaleString("ko-KR")}개 일정을 등록했습니다.`);
      if (added[0]) { setSelectedDate(added[0].event_date); selectMonth(added[0].event_date.slice(0, 7)); }
      setReload((value) => value + 1);
    }} /> : null}
    {editor ? <CalendarEventForm event={editor.event} date={editor.date} types={types} courses={courses} initialCourseId={initialCourseId} onClose={() => setEditor(null)} onSaved={(event) => {
      mutation.current += 1; setEvents((current) => [...current.filter((item) => item.id !== event.id), event].sort((a, b) => a.start_minutes - b.start_minutes));
      setSelectedDate(event.event_date); selectMonth(event.event_date.slice(0, 7)); setEditor(null); setMoveError(""); showNotice("일정을 저장했습니다."); setReload((value) => value + 1);
    }} onDeleted={(id) => { mutation.current += 1; setEvents((current) => current.filter((event) => event.id !== id)); setEditor(null); showNotice("일정을 삭제했습니다."); setReload((value) => value + 1); }} /> : null}
    {details ? <CalendarSearchDetails result={details} onClose={() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get("event") === details.id) {
        url.searchParams.delete("event");
        window.history.replaceState(null, "", url);
      }
      setDetails(null);
    }} /> : null}
    {notice ? <ToastNotice message={notice.message} eventKey={notice.id} onDismiss={() => setNotice(null)} /> : null}
  </div></>;
}

function CalendarMiniMonths({ today, selectedDate, courses, holidays, webinarColor, onSelect }: {
  today: string; selectedDate: string; courses: CalendarCourse[]; holidays: KoreanHolidayMap; webinarColor: string; onSelect: (date: string) => void;
}) {
  const thisMonth = today.slice(0, 7);
  // The main calendar's event feed covers only the currently displayed month.
  const webinars = useMemo(() => webinarsByDate(courses), [courses]);
  const markerStyle = calendarChipStyle(webinarColor);
  return <TooltipProvider delayDuration={150}><aside aria-label="미니 달력" className="grid max-h-[28dvh] shrink-0 grid-cols-2 content-start gap-2 overflow-y-auto rounded-lg border bg-background p-2 lg:max-h-full lg:w-48 lg:grid-cols-1 lg:gap-5">
    {[0, 1, 2, 3].map(offset => {
      const month = shiftMonth(thisMonth, offset);
      const label = `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
      const days = monthDays(month);
      return <section key={month} aria-label={label}>
        <h3 className="mb-1 text-center text-sm font-semibold">{label}</h3>
        <div className="grid grid-cols-7 text-center text-xs tabular-nums">
          {["일", "월", "화", "수", "목", "금", "토"].map(day => <span key={day} aria-hidden="true" className="py-1 text-muted-foreground">{day}</span>)}
          {days.map((date, index) => {
            if (!date.startsWith(month)) return date < month ? <span key={date} /> : null;
            const scheduled = webinars.get(date);
            const day = Number(date.slice(8));
            const button = <button key={date} type="button" aria-label={`${date}로 이동`} aria-pressed={date === selectedDate}
              aria-current={date === today ? "date" : undefined} onClick={() => onSelect(date)}
              className={cn("grid h-6 place-items-center rounded-md hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
                index % 7 === 0 && "text-red-600", index % 7 === 6 && "text-blue-600",
                (index % 7 === 0 || index % 7 === 6 || holidays[date]?.length) && "bg-red-50 dark:bg-red-950/30",
                date === today && "font-bold ring-1 ring-inset ring-primary",
                date === selectedDate && (scheduled ? "ring-2 ring-inset ring-primary" : "bg-primary text-primary-foreground hover:bg-primary"))}>
              {scheduled ? <span className="grid size-5 place-items-center rounded-full font-semibold" style={markerStyle}>{day}</span> : day}
            </button>;
            if (!scheduled) return button;
            return <Tooltip key={date}>
              <TooltipTrigger asChild>{button}</TooltipTrigger>
              <TooltipContent side="right" sideOffset={5} collisionPadding={8} className="max-w-[min(18rem,calc(100vw-1rem))]">
                <span className="grid gap-1 break-keep leading-snug [overflow-wrap:anywhere]">
                  {scheduled.map(course => <span key={course.id}>
                    <strong>{course.instructor_name || "강사 미정"}</strong> / {course.name}
                  </span>)}
                </span>
              </TooltipContent>
            </Tooltip>;
          })}
        </div>
      </section>;
    })}
  </aside></TooltipProvider>;
}

function CalendarSearchResults({ results, pending, onSelect }: { results: CalendarSearchResult[]; pending: boolean; onSelect: (result: CalendarSearchResult) => void }) {
  return <section data-calendar-search-results className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-background p-3">
    <h2 className="mb-2 text-base font-semibold">검색 결과</h2>
    {pending ? <p role="status" className="text-sm text-muted-foreground">검색 중…</p> : results.length ? <ul className="divide-y">{results.map((result) => <li key={result.id}>
      <button type="button" className="w-full px-1 py-3 text-left hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring" onClick={() => onSelect(result)}>
        <p className="font-medium">{result.title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{result.event_date.replaceAll("-", ".")} · {result.time_label} · {result.detail_label}</p>
      </button>
    </li>)}</ul> : <p className="text-sm text-muted-foreground">일치하는 일정이 없습니다.</p>}
  </section>;
}

function CalendarSearchDetails({ result, onClose }: { result: CalendarSearchResult; onClose: () => void }) {
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader><DialogTitle>{result.title}</DialogTitle></DialogHeader>
      <dl className="space-y-3 text-sm">
        <div><dt className="text-muted-foreground">일시</dt><dd>{result.event_date.replaceAll("-", ".")} · {result.time_label}</dd></div>
        <div><dt className="text-muted-foreground">구분</dt><dd>{result.detail_label}</dd></div>
        {result.location_label ? <div><dt className="text-muted-foreground">장소</dt><dd>{result.location_label}</dd></div> : null}
        {result.course ? <div><dt className="text-muted-foreground">강의</dt><dd>{result.course.name} · {result.course.instructor_name}</dd></div> : null}
        {result.notes ? <div><dt className="text-muted-foreground">메모</dt><dd className="whitespace-pre-wrap break-words">{result.notes}</dd></div> : null}
      </dl>
      <DialogFooter>{result.href ? <Button asChild variant="outline"><Link href={result.href}>원래 관리 화면 열기</Link></Button> : null}<Button type="button" onClick={onClose}>닫기</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function CalendarSourceLink({ event, backgroundColor, lineClamp, muted = false }: { event: CalendarSourceEvent; backgroundColor: string; lineClamp: "line-clamp-1" | "line-clamp-3"; muted?: boolean }) {
  return <Link href={event.href} draggable={false} onDragStart={(e) => e.preventDefault()} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
    title={`${event.title} · ${event.time_label} · 원래 관리 화면에서 수정`}
    style={calendarChipStyle(backgroundColor)}
    className={cn("block w-full rounded px-1 py-0.5 text-left text-[10px] font-medium whitespace-normal break-words focus-visible:outline-2 focus-visible:outline-ring sm:px-2 sm:text-xs", lineClamp, muted && "opacity-20 grayscale")}>
    <span className="hidden sm:inline">{event.time_label} </span>{event.title}
  </Link>;
}
