"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatKoreaWeekday } from "@/lib/course-operations/schedule";
import { sessionFormats, giftFormats, nextPaidSession, type PaidSession, type PaidGift } from "@/lib/course-operations/information";
import type { CourseOptionDraft } from "@/lib/course-operations/types";
import { CourseOptionsEditor } from "./course-options-editor";
import { GiftFolderField } from "./gift-folder-field";
import { useCourseInformationSave } from "./use-course-information-save";

type Props = {
  saveEndpoint: string;
  folderCheckEndpoint: string;
  startDate: string;
  initialRevision: number;
  initialSessions: PaidSession[];
  initialGifts: PaidGift[];
  initialGiftFolder: string;
  initialOptions?: CourseOptionDraft[];
};

function Section({ title, addLabel, onAdd, feedback, children }: {
  title: string; addLabel: string; onAdd: () => void; feedback: ReactNode; children: ReactNode;
}) {
  return <Card>
    <CardHeader className="flex flex-row flex-wrap items-center gap-2">
      <CardTitle className="mr-auto">{title}</CardTitle>
      {feedback}<Button size="sm" variant="outline" onClick={onAdd}><Plus />{addLabel}</Button>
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

export function CourseInformationEditor({ saveEndpoint, folderCheckEndpoint, startDate, initialRevision, initialSessions, initialGifts, initialGiftFolder, initialOptions }: Props) {
  const [sessions, setSessions] = useState(initialSessions);
  const [gifts, setGifts] = useState(initialGifts);
  const [options, setOptions] = useState(initialOptions ?? []);
  const [optionsDirty, setOptionsDirty] = useState(false);
  const onOptionsSaved = useCallback((rows: CourseOptionDraft[]) => {
    setOptions(rows.map(row => ({ ...row, listPrice: String(row.listPrice), salePrice: String(row.salePrice) })));
    setOptionsDirty(false);
  }, []);
  const { states, enqueue, flush, retry } = useCourseInformationSave(saveEndpoint, initialRevision, onOptionsSaved);

  function feedback(section: "sessions" | "gifts" | "giftFolder") {
    const state = states[section];
    if (!state || state.phase === "saved") return null;
    if (state.phase === "error") return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
      {state.message}
      {!state.conflict && <Button size="sm" variant="outline" onClick={() => retry(section)}>다시 저장</Button>}
    </div>;
    return <span role="status" className="text-sm text-muted-foreground">{state.phase === "waiting" ? "저장 대기 중" : "저장 중…"}</span>;
  }

  function changeSessions(rows: PaidSession[], immediate = false) {
    setSessions(rows);
    enqueue({ section: "sessions", rows }, immediate);
  }
  function editSession(id: string, patch: Partial<PaidSession>) {
    changeSessions(sessions.map(row => row.id === id ? { ...row, ...patch } : row));
  }
  function changeGifts(rows: PaidGift[], immediate = false) {
    setGifts(rows);
    enqueue({ section: "gifts", rows }, immediate);
  }
  function editGift(id: string, patch: Partial<PaidGift>) {
    changeGifts(gifts.map(row => row.id === id ? { ...row, ...patch } : row));
  }

  return <>
    <Section title="유료 강의 커리큘럼" addLabel="회차 추가" feedback={feedback("sessions")}
      onAdd={() => changeSessions([...sessions, nextPaidSession(sessions, startDate)], true)}>
      {sessions.length ? <Table className="min-w-[920px]" onBlur={() => void flush()}>
        <TableHeader><TableRow>{["회차", "형태", "진행일", "요일", "시작시간 (24시간)", "제목", "상세 내용", "삭제"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{sessions.map((row, index) => {
          const label = `${index + 1}번째 행`;
          return <TableRow key={row.id}>
            <TableCell><Input aria-label={label + " 회차"} className="w-16" type="number" min="1" step="1" value={row.number || ""}
              onChange={e => editSession(row.id, { number: Number(e.target.value) })} /></TableCell>
            <TableCell><select aria-label={label + " 형태"} className={selectClass} value={row.format}
              onChange={e => editSession(row.id, { format: e.target.value as PaidSession["format"] })}>
              {sessionFormats.map(value => <option key={value}>{value}</option>)}</select></TableCell>
            <TableCell><Input aria-label={label + " 진행일"} type="date" value={row.date} onChange={e => editSession(row.id, { date: e.target.value })} /></TableCell>
            <TableCell>{formatKoreaWeekday(row.date)}</TableCell>
            <TableCell><Input aria-label={label + " 시작시간"} className="w-20" placeholder="20:00" maxLength={5}
              value={row.time} onChange={e => editSession(row.id, { time: e.target.value })} /></TableCell>
            <TableCell className="w-1/5"><Input aria-label={label + " 제목"} maxLength={300} value={row.title} onChange={e => editSession(row.id, { title: e.target.value })} /></TableCell>
            <TableCell className="w-1/3"><Textarea aria-label={label + " 상세 내용"} rows={2} className="min-h-10" maxLength={20000} value={row.details}
              onChange={e => editSession(row.id, { details: e.target.value })} /></TableCell>
            <TableCell><DeleteRow label={label + " 회차"} onDelete={() => changeSessions(sessions.filter(item => item.id !== row.id), true)} /></TableCell>
          </TableRow>;
        })}</TableBody></Table> : <p className="text-sm text-muted-foreground">등록된 회차가 없습니다.</p>}
    </Section>
    <Section title="유료 강의 선물 목록" addLabel="선물 추가" feedback={feedback("gifts")}
      onAdd={() => changeGifts([...gifts, { id: crypto.randomUUID(), name: "", format: "PDF", valueWon: null }], true)}>
      <GiftFolderField checkEndpoint={folderCheckEndpoint} initialUrl={initialGiftFolder} feedback={feedback("giftFolder")}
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
      onSave={() => enqueue({ section: "options", rows: options }, true)}
      busy={states.options?.phase === "saving" || states.options?.phase === "waiting"} dirty={optionsDirty} />}
  </>;
}
