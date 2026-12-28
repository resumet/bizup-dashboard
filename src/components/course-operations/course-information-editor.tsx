"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDownNarrowWide, CalendarDays, GripVertical, Plus, RotateCcw, Trash2 } from "lucide-react";
import { minimumSessionDate, moveSession, numberSessions, sortSessionsByDate } from "@/lib/course-operations/information";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatKoreaWeekday } from "@/lib/course-operations/schedule";
import { sessionFormats, giftFormats, defaultSessionTime, sessionTimePattern, nextPaidSession, readClasses, writeClasses, changedSession, copySessions, type CurriculumClass, type CurriculumRow, type PaidSession, type PaidGift } from "@/lib/course-operations/information";
import type { CourseOptionDraft } from "@/lib/course-operations/types";
import { CourseOptionsEditor } from "./course-options-editor";
import { GiftFolderField } from "./gift-folder-field";
import { useCourseInformationSave } from "./use-course-information-save";
import { curriculumCalendarUrl } from "./curriculum-calendar";
import { toast } from "@/components/ui/toast";

type Props = {
  courseName: string;
  saveEndpoint: string;
  folderCheckEndpoint: string;
  startDate: string;
  initialRevision: number;
  initialSessions: CurriculumRow[];
  initialGifts: PaidGift[];
  initialGiftFolder: string;
  initialOptions?: CourseOptionDraft[];
};

function ResetSection({ title, description, saving, onReset }: {
  title: string; description: string; saving: boolean; onReset: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  async function confirm() {
    setPending(true);
    try { if (await onReset()) setOpen(false); }
    finally { setPending(false); }
  }
  return <Dialog open={open} onOpenChange={next => { if (!pending) setOpen(next); }}>
    <DialogTrigger asChild><Button type="button" size="sm" variant="outline" className="text-destructive" aria-label={title + " 리셋"}>
      <RotateCcw />리셋</Button></DialogTrigger>
    <DialogContent className="sm:max-w-md" showCloseButton={!pending}>
      <DialogHeader><DialogTitle>{title} 리셋</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>취소</Button>
        <Button type="button" variant="destructive" disabled={saving || pending} onClick={confirm}>
          {pending ? "리셋 중…" : saving ? "저장 중…" : "리셋 실행"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

function Section({ title, addLabel, onAdd, feedback, resetButton, action, children }: {
  title: string; addLabel: string; onAdd: () => void; feedback: ReactNode; resetButton: ReactNode; action?: ReactNode; children: ReactNode;
}) {
  return <Card>
    <CardHeader className="flex flex-row flex-wrap items-center gap-2">
      <CardTitle className="mr-auto">{title}</CardTitle>
      {feedback}{action}{resetButton}<Button size="sm" variant="outline" onClick={onAdd}><Plus />{addLabel}</Button>
    </CardHeader>
    <CardContent>{children}</CardContent>
  </Card>;
}

function DeleteRow({ label, onDelete }: { label: string; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) return <div className="flex gap-1">
    <Button size="sm" variant="destructive" aria-label={label + " 삭제 확인"} onClick={onDelete}>삭제 확인</Button>
    <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>취소</Button>
  </div>;
  return <Button size="sm" variant="ghost" className="text-destructive" aria-label={label + " 삭제"} onClick={() => setConfirming(true)}><Trash2 />삭제</Button>;
}

const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";

function GiftValueInput({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  return <Input aria-label={label} inputMode="numeric" placeholder="0" className="w-36 text-right tabular-nums"
    value={value?.toLocaleString("ko-KR") ?? ""} onChange={event => {
      const input = event.currentTarget;
      const raw = input.value;
      const digits = raw.replace(/[,\s₩원]/gu, "");
      const amount = digits ? Number(digits) : null;
      if (!/^\d*$/u.test(digits) || (amount !== null && !Number.isSafeInteger(amount))) return;
      const formatted = amount?.toLocaleString("ko-KR") ?? "";
      if (formatted !== raw) {
        let remaining = raw.slice(input.selectionStart ?? raw.length).replace(/\D/gu, "").length;
        let caret = formatted.length;
        while (caret > 0 && remaining > 0) {
          if (formatted[--caret] !== ",") remaining--;
        }
        if ((event.nativeEvent as InputEvent).inputType === "deleteContentBackward" && formatted[caret - 1] === ",") caret--;
        input.value = formatted;
        input.setSelectionRange(caret, caret);
      }
      if (amount !== (value ?? null)) onChange(amount);
    }} />;
}

function startSessionDrag(handle: HTMLButtonElement, from: number, startY: number) {
  const body = handle.closest("tbody")!;
  const rows = Array.from(body.rows);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const row of rows) row.getAnimations().forEach(animation => animation.cancel());
  // Measure once, before shifting neighbors, so moving rows cannot change the drop target.
  const origin = body.getBoundingClientRect().top;
  const bounds = rows.map(row => row.getBoundingClientRect());
  const centers = bounds.map(rect => rect.top - origin + rect.height / 2);
  const active = rows[from];
  const height = bounds[from].height;
  const pointerOffset = startY - origin;
  rows.forEach(row => {
    row.style.transition = reduced || row === active ? "none" : "transform 180ms cubic-bezier(.2,.8,.2,1)";
  });
  Object.assign(active.style, {
    position: "relative", zIndex: "10", backgroundColor: "var(--card)",
    outline: "3px solid #facc15", outlineOffset: "-3px",
    boxShadow: "0 10px 22px -4px rgb(15 23 42 / 32%), 0 3px 6px rgb(15 23 42 / 12%)",
  });
  return {
    from, to: from, rows, reduced,
    update(x: number, y: number) {
      const rect = body.getBoundingClientRect();
      const dy = y - rect.top - pointerOffset;
      const offset = Math.max(origin - bounds[from].top, Math.min(dy, origin + rect.height - bounds[from].bottom));
      active.style.transform = `translateY(${offset}px)`;
      const center = centers[from] + dy;
      let to = from;
      if (dy < 0) {
        while (to > 0 && center - height / 2 < centers[to - 1]) to--;
      } else {
        while (to < rows.length - 1 && center + height / 2 > centers[to + 1]) to++;
      }
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) to = -1;
      if (this.to === to) return;
      this.to = to;
      rows.forEach((row, i) => {
        if (i === from) return;
        const shift = to >= 0 && i >= to && i < from ? height : i > from && i <= to ? -height : 0;
        row.style.transform = `translateY(${shift}px)`;
      });
    },
    clear() {
      for (const row of rows) {
        row.style.removeProperty("transform");
        row.style.removeProperty("transition");
      }
      for (const key of ["position", "z-index", "background-color", "outline", "outline-offset", "box-shadow"]) active.style.removeProperty(key);
    },
  };
}

function CurriculumBlock({ group, index, classes, startDate, update, remove, flush }: {
  group: CurriculumClass; index: number; classes: CurriculumClass[]; startDate: string;
  update: (patch: Partial<CurriculumClass>, immediate?: boolean) => void;
  remove: () => void; flush: () => void;
}) {
  const [sourceId, setSourceId] = useState("");
  const drag = useRef<ReturnType<typeof startSessionDrag> | null>(null);
  const settling = useRef<Map<HTMLTableRowElement, number> | null>(null);
  const [confirm, setConfirm] = useState(false);
  const sources = classes.filter(item => item.id !== group.id && item.sessions.length);
  const source = sources.find(item => item.id === sourceId) ?? sources[0];
  const name = group.name.trim() || `클래스 ${index + 1}`;
  const { sessions } = group;
  const baseline = index ? new Map(classes[0].sessions.map(row => [row.number, row])) : null;
  function changeSessions(rows: PaidSession[], immediate = false) {
    update({ sessions: numberSessions(rows) }, immediate);
  }
  function move(from: number, to: number) {
    const next = moveSession(sessions, from, to);
    if (next !== sessions) changeSessions(next, true);
  }
  useLayoutEffect(() => {
    if (!settling.current) return;
    for (const [row, top] of settling.current) {
      const offset = top - row.getBoundingClientRect().top;
      if (Math.abs(offset) > 0.5) row.animate(
        [{ transform: `translateY(${offset}px)` }, { transform: "translateY(0)" }],
        { duration: 160, easing: "ease-out" },
      );
    }
    settling.current = null;
  }, [sessions]);
  function finishDrag(commit: boolean) {
    if (!drag.current) return;
    const current = drag.current;
    drag.current = null;
    const changed = commit && current.to >= 0 && current.to !== current.from;
    if (changed && !current.reduced) {
      settling.current = new Map(current.rows.map(row => [row, row.getBoundingClientRect().top]));
    }
    current.clear();
    if (changed) move(current.from, current.to);
  }
  function editSession(id: string, patch: Partial<PaidSession>) {
    changeSessions(sessions.map(row => row.id === id ? { ...row, ...patch } : row));
  }
  function importSessions() {
    if (source) changeSessions(copySessions(source.sessions), true);
    setConfirm(false);
  }
  return <section aria-label={name} className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm">
    <header className="flex flex-wrap items-center gap-2 border-b bg-muted/60 px-3 py-3 sm:px-4">
      <div className="mr-auto flex min-w-0 items-center gap-3">
        <h3 className="shrink-0 border-l-4 border-primary pl-2 text-sm font-semibold">
          <label htmlFor={"curriculum-" + group.id}>
            {index === 0 ? "기준 클래스" : "클래스 " + (index + 1).toLocaleString("ko-KR")}
          </label>
        </h3>
        <Input id={"curriculum-" + group.id} className="w-44 min-w-0 scroll-mt-24 bg-background font-medium sm:w-56" aria-label={`${index + 1}번째 클래스 이름`} maxLength={100}
          value={group.name} placeholder="클래스 이름" onChange={e => update({ name: e.target.value })} onBlur={flush} />
      </div>
      {index > 0 && source && <>
        <select className={selectClass + " max-w-52"} aria-label={name + " 가져올 클래스"} value={source.id}
          onChange={event => setSourceId(event.target.value)}>
          {classes.map((item, i) => item.id !== group.id && item.sessions.length > 0 &&
            <option key={item.id} value={item.id}>{i + 1}. {item.name || "이름 없음"}</option>)}
        </select>
        <Button type="button" size="sm" variant="outline" onClick={() => sessions.length ? setConfirm(true) : importSessions()}>커리큘럼 가져오기</Button>
        <Dialog open={confirm} onOpenChange={setConfirm}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>커리큘럼을 교체할까요?</DialogTitle>
              <DialogDescription>{name}의 기존 회차를 모두 지우고 {source.name || "선택한 클래스"}의 회차를 복사합니다.</DialogDescription>
            </DialogHeader>
            <DialogFooter><Button variant="outline" onClick={() => setConfirm(false)}>취소</Button>
              <Button onClick={importSessions}>교체하기</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </>}
      <Button type="button" size="sm" variant="outline" disabled={sessions.length < 2}
        onClick={() => changeSessions(sortSessionsByDate(sessions), true)}><ArrowDownNarrowWide />진행일순 정렬</Button>
      <Button size="sm" variant="outline" onClick={() => changeSessions([...sessions, nextPaidSession(sessions, startDate)], true)}><Plus />회차 추가</Button>
      {index > 0 && <DeleteRow label={name + " 클래스"} onDelete={remove} />}
    </header>
      {sessions.length ? <Table className="min-w-[920px]" onBlur={() => void flush()}>
        <TableHeader><TableRow>{["회차", "형태", "진행일", "요일", "시작시간 (24시간)", "제목", "상세 내용", "삭제"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{sessions.map((row, index) => {
          const label = `${name} ${index + 1}번째 행`;
          const different = baseline && changedSession(row, baseline.get(row.number));
          const minDate = minimumSessionDate(sessions[index - 1]);
          return <TableRow key={row.id} data-session={row.id} className={different ? "bg-yellow-100 hover:bg-yellow-100 dark:bg-yellow-900/60" : undefined}>
            <TableCell><div className="flex items-center gap-1">
              <button type="button" disabled={sessions.length < 2} aria-label={label + " 순서 변경"}
                title="드래그하거나 위아래 방향키로 순서 변경" aria-keyshortcuts="ArrowUp ArrowDown"
                className="flex size-8 touch-none select-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted enabled:cursor-grab active:cursor-grabbing disabled:opacity-40"
                onKeyDown={event => {
                  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                  event.preventDefault();
                  move(index, index + (event.key === "ArrowUp" ? -1 : 1));
                }}
                onPointerDown={event => {
                  if (!event.isPrimary || event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = startSessionDrag(event.currentTarget, index, event.clientY);
                }}
                onPointerMove={event => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                  if (event.clientY < 64) window.scrollBy(0, -20);
                  else if (event.clientY > window.innerHeight - 64) window.scrollBy(0, 20);
                  drag.current?.update(event.clientX, event.clientY);
                }}
                onPointerUp={event => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                  drag.current?.update(event.clientX, event.clientY);
                  finishDrag(true);
                }}
                onPointerCancel={() => finishDrag(false)}
                onLostPointerCapture={() => finishDrag(false)}
              ><GripVertical className="size-4" /></button>
              {different && <span className="sr-only">{baseline.has(row.number) ? "변경 회차" : "추가 회차"}</span>}
              <span className="font-medium tabular-nums">{row.number.toLocaleString("ko-KR")}회차</span>
            </div></TableCell>
            <TableCell><select aria-label={label + " 형태"} className={selectClass} value={row.format}
              onChange={e => editSession(row.id, { format: e.target.value as PaidSession["format"] })}>
              {sessionFormats.map(value => <option key={value}>{value}</option>)}</select></TableCell>
            <TableCell><Input aria-label={label + " 진행일"} type="date" value={row.date} min={minDate}
              onChange={event => {
                const date = event.target.value;
                if (!date || (minDate && date < minDate)) return;
                editSession(row.id, { date });
              }} /></TableCell>
            <TableCell>{formatKoreaWeekday(row.date)}</TableCell>
            <TableCell><div className="flex items-center gap-2">
              <Input aria-label={label + " 시작시간"} className="w-20 tabular-nums" placeholder="HH:mm" maxLength={5}
                disabled={row.timeUndecided} value={row.timeUndecided ? "미정" : row.time}
                onChange={e => editSession(row.id, { time: e.target.value })} />
              <label className="inline-flex items-center gap-1 whitespace-nowrap text-sm">
                <input type="checkbox" aria-label={label + " 시작시간 미정"} checked={row.timeUndecided ?? false}
                  onChange={e => editSession(row.id, { timeUndecided: e.target.checked, time: sessionTimePattern.test(row.time) ? row.time : defaultSessionTime })} />
                미정
              </label>
            </div></TableCell>
            <TableCell className="w-1/5"><Input aria-label={label + " 제목"} maxLength={300} value={row.title} onChange={e => editSession(row.id, { title: e.target.value })} /></TableCell>
            <TableCell className="w-1/3"><Textarea aria-label={label + " 상세 내용"} rows={2} className="min-h-10" maxLength={20000} value={row.details}
              onChange={e => editSession(row.id, { details: e.target.value })} /></TableCell>
            <TableCell><DeleteRow label={label + " 회차"} onDelete={() => changeSessions(sessions.filter(item => item.id !== row.id), true)} /></TableCell>
          </TableRow>;
        })}</TableBody></Table> : <p className="px-4 py-6 text-center text-sm text-muted-foreground">등록된 회차가 없습니다.</p>}
  </section>;
}

export function CourseInformationEditor({ courseName, saveEndpoint, folderCheckEndpoint, startDate, initialRevision, initialSessions, initialGifts, initialGiftFolder, initialOptions }: Props) {
  const [classes, setClasses] = useState(() => readClasses(initialSessions).map(group => ({ ...group, sessions: numberSessions(group.sessions) })));
  const [gifts, setGifts] = useState(initialGifts);
  const [giftResets, setGiftResets] = useState(0);
  const [options, setOptions] = useState(initialOptions ?? []);
  const [optionsDirty, setOptionsDirty] = useState(false);
  const onOptionsSaved = useCallback((rows: CourseOptionDraft[]) => {
    setOptions(rows.map(row => ({ ...row, listPrice: String(row.listPrice), salePrice: String(row.salePrice) })));
    setOptionsDirty(false);
  }, []);
  const { states, enqueue, flush, retry, reset } = useCourseInformationSave(saveEndpoint, initialRevision, onOptionsSaved);
  const saving = Object.values(states).some(state => state.phase === "saving" || state.phase === "waiting");

  function feedback(section: "sessions" | "gifts" | "giftFolder") {
    const state = states[section];
    if (!state || state.phase === "saved") return null;
    if (state.phase === "error") return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
      {state.message}
      {!state.conflict && <Button size="sm" variant="outline" onClick={() => retry(section)}>다시 저장</Button>}
    </div>;
    return <span role="status" className="text-sm text-muted-foreground">{state.phase === "waiting" ? "저장 대기 중" : "저장 중…"}</span>;
  }

  function changeClasses(next: CurriculumClass[], immediate = false) {
    setClasses(next);
    enqueue({ section: "sessions", rows: writeClasses(next) }, immediate);
  }
  function addClass() {
    const id = crypto.randomUUID();
    let number = classes.length + 1;
    while (classes.some(group => group.name === `클래스 ${number}`)) number++;
    changeClasses([...classes, { id, name: `클래스 ${number}`, sessions: [] }], true);
    requestAnimationFrame(() => {
      const input = document.getElementById("curriculum-" + id);
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.select();
      }
    });
  }
  function changeGifts(rows: PaidGift[], immediate = false) {
    setGifts(rows);
    enqueue({ section: "gifts", rows }, immediate);
  }
  function editGift(id: string, patch: Partial<PaidGift>) {
    changeGifts(gifts.map(row => row.id === id ? { ...row, ...patch } : row));
  }

  function openCalendar() {
    const url = curriculumCalendarUrl(classes, courseName);
    if (!url) {
      toast("회차의 진행일을 입력해 주세요.", { tone: "info" });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return <>
    <Section title="유료 강의 커리큘럼" addLabel="클래스 추가" feedback={feedback("sessions")}
      action={<Button type="button" size="sm" variant="outline" onClick={openCalendar}>
        <CalendarDays />달력으로 표시하기<span className="sr-only"> (새 창)</span>
      </Button>}
      resetButton={<ResetSection title="유료 강의 커리큘럼" saving={saving} onReset={() => reset("sessions", rows => setClasses(readClasses(rows)))}
        description="모든 클래스와 회차를 지우고 개강일부터 매주 온라인 20:00에 진행하는 기본 8회차로 복원합니다." />}
      onAdd={addClass}>
      <div className="space-y-6">
        {classes.map((group, index) => <CurriculumBlock key={group.id} group={group} index={index} classes={classes}
          startDate={startDate} flush={() => void flush()}
          update={(patch, immediate) => changeClasses(classes.map(item => item.id === group.id ? { ...item, ...patch } : item), immediate)}
          remove={() => changeClasses(classes.filter(item => item.id !== group.id), true)} />)}
      </div>
    </Section>
    <Section title="유료 강의 선물 목록" addLabel="선물 추가" feedback={feedback("gifts")}
      resetButton={<ResetSection title="유료 강의 선물 목록" saving={saving} onReset={() => reset("gifts", rows => {
        setGifts(rows);
        setGiftResets(count => count + 1);
      })} description="선물 이름·형태·가치와 드라이브 폴더 주소를 지우고 빈 PDF 선물 10개로 복원합니다." />}
      onAdd={() => changeGifts([...gifts, { id: crypto.randomUUID(), name: "", format: "PDF", valueWon: null }], true)}>
      <GiftFolderField key={giftResets} checkEndpoint={folderCheckEndpoint} initialUrl={giftResets ? "" : initialGiftFolder} feedback={feedback("giftFolder")}
        onSave={url => enqueue({ section: "giftFolder", url })} onBlur={() => void flush()} />
      {gifts.length ? <Table onBlur={() => void flush()}><TableHeader><TableRow>
        <TableHead className="w-12 text-center">번호</TableHead><TableHead>선물 이름</TableHead><TableHead>형태</TableHead><TableHead>가치(원)</TableHead><TableHead>삭제</TableHead>
      </TableRow></TableHeader><TableBody>{gifts.map((row, index) => {
        const label = `${index + 1}번째 선물`;
        return <TableRow key={row.id}>
          <TableCell className="text-center tabular-nums">{index + 1}</TableCell>
          <TableCell><Input aria-label={label + " 이름"} maxLength={300} value={row.name} onChange={e => editGift(row.id, { name: e.target.value })} /></TableCell>
          <TableCell><select aria-label={label + " 형태"} className={selectClass} value={row.format} onChange={e => editGift(row.id, { format: e.target.value as PaidGift["format"] })}>
            {giftFormats.map(value => <option key={value}>{value}</option>)}</select></TableCell>
          <TableCell><GiftValueInput label={label + " 가치(원)"} value={row.valueWon} onChange={valueWon => editGift(row.id, { valueWon })} /></TableCell>
          <TableCell><DeleteRow label={label} onDelete={() => changeGifts(gifts.filter(item => item.id !== row.id), true)} /></TableCell>
        </TableRow>;
      })}</TableBody></Table> : <p className="text-sm text-muted-foreground">등록된 선물이 없습니다.</p>}
      <div className="mt-3 flex items-center justify-end gap-4 border-t pt-3 text-sm">
        <span>선물 가치 총합</span>
        <strong className="tabular-nums">{gifts.reduce((sum, gift) => sum + BigInt(gift.valueWon ?? 0), BigInt(0)).toLocaleString("ko-KR")}원</strong>
      </div>
    </Section>
    {initialOptions && <CourseOptionsEditor options={options} onChange={rows => { setOptions(rows); setOptionsDirty(true); }}
      resetButton={<ResetSection title="강의 옵션과 가격" saving={saving} onReset={() => reset("options", onOptionsSaved)}
        description="입력한 옵션과 가격을 기본반·프리미엄반의 기본 가격으로 복원하고, 옵션별 단톡방 주소와 입장코드를 지웁니다." />}
      onSave={() => enqueue({ section: "options", rows: options }, true)}
      busy={states.options?.phase === "saving" || states.options?.phase === "waiting"} dirty={optionsDirty} />}
  </>;
}
