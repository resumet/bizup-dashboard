"use client";

import { useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { formatKoreaWeekday } from "@/lib/course-operations/schedule";
import { sessionFormats, giftFormats, type PaidSession, type PaidGift } from "@/lib/course-operations/information";
import type { CourseOptionDraft } from "@/lib/course-operations/types";
import { CourseOptionsEditor } from "./course-options-editor";

type Editor = { section: "sessions"; row: PaidSession } | { section: "gifts"; row: PaidGift };
type Props = {
  courseId: string;
  initialRevision: number;
  initialSessions: PaidSession[];
  initialGifts: PaidGift[];
  initialOptions: CourseOptionDraft[];
};

function applyRow<T extends { id: string }>(rows: T[], row: T, remove: boolean) {
  if (remove) return rows.filter(item => item.id !== row.id);
  return rows.some(item => item.id === row.id) ? rows.map(item => item.id === row.id ? row : item) : [...rows, row];
}

function Section({ title, addLabel, onAdd, busy, children }: {
  title: string; addLabel: string; onAdd: () => void; busy: boolean; children: ReactNode;
}) {
  return <Card><CardHeader className="flex flex-row items-center justify-between gap-2">
    <CardTitle>{title}</CardTitle><Button size="sm" variant="outline" disabled={busy} onClick={onAdd}><Plus />{addLabel}</Button>
  </CardHeader><CardContent>{children}</CardContent></Card>;
}

const field = "grid gap-1.5 text-sm font-medium";
const selectClass = "h-10 w-full rounded-md border bg-background px-3 text-sm";
const titleLink = "text-left font-medium text-primary underline underline-offset-4";

export function CourseInformationEditor({ courseId, initialRevision, initialSessions, initialGifts, initialOptions }: Props) {
  const [revision, setRevision] = useState(initialRevision);
  const [sessions, setSessions] = useState(initialSessions);
  const [gifts, setGifts] = useState(initialGifts);
  const [options, setOptions] = useState(initialOptions);
  const [optionsDirty, setOptionsDirty] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const existing = editor && (editor.section === "sessions" ? sessions : gifts).some(row => row.id === editor.row.id);
  function open(next: Editor) {
    if (pending.current) return;
    setConfirmDelete(false);
    setEditor(next);
  }

  async function save(section: "sessions" | "gifts" | "options", rows: PaidSession[] | PaidGift[] | CourseOptionDraft[], removing = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/information`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision, section, rows }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "저장하지 못했습니다.");
      setRevision(data.revision);
      if (section === "sessions") setSessions(data.rows);
      if (section === "gifts") setGifts(data.rows);
      if (section === "options") {
        setOptions(data.rows.map((row: CourseOptionDraft) => ({ ...row, listPrice: String(row.listPrice), salePrice: String(row.salePrice) })));
        setOptionsDirty(false);
      }
      toast(removing ? "삭제했습니다." : "저장했습니다.");
      setEditor(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "저장하지 못했습니다.", { tone: "error" });
    } finally { pending.current = false; setBusy(false); }
  }

  function submitEditor(remove: boolean) {
    if (!editor) return;
    if (editor.section === "sessions") void save("sessions", applyRow(sessions, editor.row, remove), remove);
    else void save("gifts", applyRow(gifts, editor.row, remove), remove);
  }

  return <>
    <Section title="유료 강의 커리큘럼" addLabel="회차 추가" busy={busy} onAdd={() => open({ section: "sessions", row: {
      id: crypto.randomUUID(), number: sessions.reduce((n, row) => Math.max(n, row.number), 0) + 1,
      format: "온라인", date: "", time: "", title: "", details: "",
    } })}>
      {sessions.length ? <Table><TableHeader><TableRow>{["회차", "제목", "형태", "진행일", "시작시간"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{sessions.map(row => <TableRow key={row.id}>
          <TableCell>{row.number}회차</TableCell><TableCell><button className={titleLink} onClick={() => open({ section: "sessions", row })}>{row.title}</button></TableCell>
          <TableCell>{row.format}</TableCell><TableCell>{row.date} ({formatKoreaWeekday(row.date)})</TableCell><TableCell>{row.time}</TableCell>
        </TableRow>)}</TableBody></Table> : <p className="text-sm text-muted-foreground">등록된 회차가 없습니다.</p>}
    </Section>
    <Section title="유료 강의 선물 목록" addLabel="선물 추가" busy={busy} onAdd={() => open({ section: "gifts", row: { id: crypto.randomUUID(), name: "", format: "PDF" } })}>
      {gifts.length ? <Table><TableHeader><TableRow><TableHead>선물 이름</TableHead><TableHead>형태</TableHead></TableRow></TableHeader>
        <TableBody>{gifts.map(row => <TableRow key={row.id}><TableCell><button className={titleLink} onClick={() => open({ section: "gifts", row })}>{row.name}</button></TableCell>
          <TableCell>{row.format}</TableCell></TableRow>)}</TableBody></Table> : <p className="text-sm text-muted-foreground">등록된 선물이 없습니다.</p>}
    </Section>
    <CourseOptionsEditor options={options} onChange={rows => { setOptions(rows); setOptionsDirty(true); }}
      onSave={() => void save("options", options)} busy={busy} dirty={optionsDirty} />
    <Dialog open={!!editor} onOpenChange={value => { if (!value && !pending.current) setEditor(null); }}>
      {editor && <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{editor.section === "sessions" ? "회차" : "선물"} {confirmDelete ? "삭제" : existing ? "수정" : "추가"}</DialogTitle></DialogHeader>
        {confirmDelete ? <>
          <p>‘{editor.section === "sessions" ? editor.row.title : editor.row.name}’ 항목을 삭제할까요?</p>
          <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setConfirmDelete(false)}>취소</Button>
            <Button variant="destructive" disabled={busy} onClick={() => submitEditor(true)}>삭제 확인</Button></DialogFooter>
        </> : <form className="space-y-5" onSubmit={event => { event.preventDefault(); submitEditor(false); }}>
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            {editor.section === "sessions" ? <>
              <label className={field}>회차<Input type="number" min="1" step="1" required value={editor.row.number || ""}
                onChange={e => setEditor({ ...editor, row: { ...editor.row, number: Number(e.target.value) } })} /></label>
              <label className={field}>형태<select className={selectClass} value={editor.row.format} onChange={e => setEditor({ ...editor, row: { ...editor.row, format: e.target.value as PaidSession["format"] } })}>
                {sessionFormats.map(value => <option key={value}>{value}</option>)}</select></label>
              <label className={field}>진행 년월일<Input type="date" required value={editor.row.date} onChange={e => setEditor({ ...editor, row: { ...editor.row, date: e.target.value } })} /></label>
              <label className={field}>요일<Input readOnly value={editor.row.date ? formatKoreaWeekday(editor.row.date) + "요일" : ""} /></label>
              <label className={field}>시작시간 (24시간)<Input required placeholder="19:30" maxLength={5} pattern="([01][0-9]|2[0-3]):[0-5][0-9]" value={editor.row.time}
                onChange={e => setEditor({ ...editor, row: { ...editor.row, time: e.target.value } })} /></label>
              <label className={field + " sm:col-span-2"}>제목<Input required maxLength={300} value={editor.row.title} onChange={e => setEditor({ ...editor, row: { ...editor.row, title: e.target.value } })} /></label>
              <label className={field + " sm:col-span-2"}>상세 내용<Textarea rows={5} maxLength={20000} value={editor.row.details} onChange={e => setEditor({ ...editor, row: { ...editor.row, details: e.target.value } })} /></label>
            </> : <>
              <label className={field}>선물 이름<Input required maxLength={300} value={editor.row.name} onChange={e => setEditor({ ...editor, row: { ...editor.row, name: e.target.value } })} /></label>
              <label className={field}>형태<select className={selectClass} value={editor.row.format} onChange={e => setEditor({ ...editor, row: { ...editor.row, format: e.target.value as PaidGift["format"] } })}>
                {giftFormats.map(value => <option key={value}>{value}</option>)}</select></label>
            </>}
          </fieldset>
          <DialogFooter>{existing && <Button type="button" variant="destructive" className="sm:mr-auto" disabled={busy} onClick={() => setConfirmDelete(true)}>삭제</Button>}
            <Button type="button" variant="outline" disabled={busy} onClick={() => setEditor(null)}>취소</Button>
            <Button type="submit" disabled={busy}>{busy ? "저장 중" : "저장"}</Button>
          </DialogFooter>
        </form>}
      </DialogContent>}
    </Dialog>
  </>;
}
