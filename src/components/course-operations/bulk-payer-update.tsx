"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { CourseListItem } from "@/lib/course-operations/types";
import { formatWebinarDate, getWebinarDayDifference, sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import type { CourseOrderPreview } from "@/lib/course-orders/types";
import type { PaidRosterImportSyncResult } from "@/lib/course-orders/server";
import { resolveRosterMessageTargets } from "@/lib/messages/roster-recipients";
import { chunkMessageRecipients } from "@/lib/messages/dispatch";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";

type Course = CourseListItem;
type Review = { token: string; counts: Record<"추가" | "변경" | "제외", number> };
type Preview = { phase: "review"; review: Review; savedProducts: string[] } |
  { phase: "select"; preview: CourseOrderPreview; savedProducts: string[] };
type Entry = {
  course: Course;
  saved: string[];
  choices?: CourseOrderPreview["products"];
  products?: string[];
  review?: Review;
  applied?: boolean;
  sync?: PaidRosterImportSyncResult;
  warning?: string;
  error?: string;
  sent?: boolean;
  submittedIds?: string[];
  sendUnknown?: boolean;
};
const fmt = (value: number) => value.toLocaleString("ko-KR");
const message = (reason: unknown) => reason instanceof Error ? reason.message : "요청을 처리하지 못했습니다.";

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || "요청을 처리하지 못했습니다.");
  return body as T;
}

function orderRequest<T>(entry: Entry, file: File, action: "preview" | "apply") {
  const body = new FormData();
  body.set("file", file);
  body.set("action", action);
  body.set("preserveCourseName", "true");
  if (entry.products?.length) body.set("products", JSON.stringify(entry.products));
  if (entry.review || entry.products?.length) body.set("expectedProducts", JSON.stringify(entry.saved));
  if (entry.review) body.set("token", entry.review.token);
  return json<T>(`/api/course-operations/${entry.course.id}/orders`, { method: "POST", body });
}

export function BulkPayerUpdate({ ongoing, today, loadGroup }: {
  ongoing: Course[]; today: string; loadGroup: (status: "completed" | "preparing") => Promise<Course[]>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [courses, setCourses] = useState<Course[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [file, setFile] = useState<File>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const recent = (course: Course) => {
    const days = getWebinarDayDifference(course.free_webinar_at ?? "", today);
    return days !== null && days >= -14 && days <= 0;
  };
  async function start() {
    setOpen(true);
    if (courses.length || entries.length) return;
    setBusy("강의 목록을 불러오는 중");
    try {
      const [completed, preparing] = await Promise.all([loadGroup("completed"), loadGroup("preparing")]);
      const list = sortByNearestWebinar([...ongoing, ...completed, ...preparing], today).filter(course =>
        course.status === "completed" || (getWebinarDayDifference(course.free_webinar_at ?? "", today) ?? 1) <= 0);
      setCourses(list);
      setSelected(list.filter(recent).map(course => course.id));
    } catch (reason) { toast(message(reason), { tone: "error" }); }
    finally { setBusy(""); }
  }
  function patch(id: string, changes: Partial<Entry>) {
    setEntries(current => current.map(entry => entry.course.id === id ? { ...entry, ...changes } : entry));
  }
  async function analyze(upload: File, work: Entry[]) {
    setFile(upload);
    setEntries(work);
    try {
      for (const entry of work) {
        if (entry.applied || entry.review) continue;
        setBusy(`${entry.course.name} 분석 중`);
        try {
          const preview = await orderRequest<Preview>(entry, upload, "preview");
          if (preview.phase === "review") patch(entry.course.id, { review: preview.review, saved: preview.savedProducts, error: undefined });
          else if (preview.savedProducts.length) patch(entry.course.id, { warning: "연결된 주문항목이 파일에 없어 건너뜁니다.", saved: preview.savedProducts });
          else patch(entry.course.id, { choices: preview.preview.products, products: [], error: undefined });
        } catch (reason) { patch(entry.course.id, { error: message(reason) }); }
      }
    } finally { setBusy(""); }
  }
  const applicable = entries.filter(e => !e.applied && (e.review || e.products?.length));
  const owners = new Map<string, string>();
  let overlap = "";
  for (const entry of entries) for (const product of entry.products ?? entry.saved) {
    if (owners.has(product) && owners.get(product) !== entry.course.id) overlap = product;
    owners.set(product, entry.course.id);
  }
  async function update() {
    if (!file || busy || overlap) return;
    let successes = 0;
    try {
      for (const entry of applicable) {
        setBusy(`${entry.course.name} 업데이트 중`);
        try {
          const preview = entry.review ? entry : await orderRequest<Preview>(entry, file, "preview");
          if (!("review" in preview) || !preview.review) throw new Error("연결할 주문항목을 확인해 주세요.");
          if (!entry.review && preview.review.counts.제외 > 0) {
            patch(entry.course.id, { review: preview.review, warning: "기존 주문에서 제외될 건수를 확인한 뒤 업데이트해 주세요." });
            continue;
          }
          const result = await orderRequest<{ warning?: string; paidRosterSync?: PaidRosterImportSyncResult }>({ ...entry, review: preview.review }, file, "apply");
          patch(entry.course.id, { applied: true, sync: result.paidRosterSync, warning: result.warning || result.paidRosterSync?.inviteWarning, error: undefined });
          successes++;
        } catch (reason) { patch(entry.course.id, { error: message(reason), review: undefined }); }
      }
      toast(`${fmt(applicable.length)}개 강의 중 ${fmt(successes)}개 주문내역을 업데이트했습니다.`, { tone: successes === applicable.length ? "success" : "error" });
    } finally { setBusy(""); }
  }
  const pending = entries.filter(e => e.sync?.invite && !e.sent && !e.sendUnknown);
  async function send() {
    if (!confirmed || busy) return;
    setConfirmed(false);
    try {
      for (const entry of pending) {
        const invite = entry.sync!.invite!;
        setBusy(`${entry.course.name} 발송 요청 중`);
        let dispatched = false;
        try {
          const base = `/api/jobs/${invite.jobId}`;
          const settings = await json<{ courseInvites: object; optionInvites: object }>(base + "/invite-settings", { cache: "no-store" });
          const submitted = new Set(entry.submittedIds);
          const targets = resolveRosterMessageTargets(invite.addedRows).map(row => row.id).filter(id => !submitted.has(id));
          for (const ids of chunkMessageRecipients(targets, 1000)) {
            dispatched = true;
            const response = await fetch(base + "/messages", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ template: "paid_invite", courseName: entry.course.name, scope: "selected", selectedIds: ids,
                reviewedIds: ids, onlyGroupChatNonParticipants: true, optionInvites: { ...settings.courseInvites, ...settings.optionInvites } }) });
            if (!response.ok) {
              if (response.status < 500) dispatched = false;
              throw new Error((await response.json()).message || "발송 요청에 실패했습니다.");
            }
            ids.forEach(id => submitted.add(id));
            patch(entry.course.id, { submittedIds: [...submitted] });
            dispatched = false;
          }
          patch(entry.course.id, { sent: true, error: undefined });
          toast(`${entry.course.name} 단톡방 안내 발송을 요청했습니다.`);
        } catch (reason) {
          const error = dispatched ? "발송 결과가 확인되지 않았습니다. 강의 발송 이력을 확인해 주세요." : message(reason);
          patch(entry.course.id, { error, sendUnknown: dispatched });
          toast(error, { tone: "error" });
        }
      }
    } finally { setBusy(""); }
  }
  function courseChoice(course: Course) {
    return <label key={course.id} className="flex items-center gap-2 py-1 text-sm">
      <input type="checkbox" checked={selected.includes(course.id)} onChange={e => setSelected(e.target.checked ? [...selected, course.id] : selected.filter(id => id !== course.id))} />
      {course.name} · {course.instructor_name} · {formatDashboardCohort(course.cohort)} <span className="ml-auto whitespace-nowrap">{formatWebinarDate(course.free_webinar_at)}</span>
    </label>;
  }
  const added = entries.flatMap(entry => (entry.sync?.invite?.addedRows ?? []).map(row => ({ course: entry.course, row })));
  return <>
    <Button variant="outline" className="min-h-10" onClick={start}>결제자 업데이트</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>결제자 업데이트</DialogTitle></DialogHeader>
        {!entries.length ? <fieldset disabled={!!busy} className="space-y-3">
          <legend className="font-semibold">강의 선택</legend>
          {courses.filter(recent).map(courseChoice)}
          <details><summary className="cursor-pointer text-sm font-medium">다른 종료 강의 더보기</summary>{courses.filter(c => !recent(c)).map(courseChoice)}</details>
          <label className="block text-sm">주문내역 엑셀 (.xlsx)
            <Input type="file" accept=".xlsx" disabled={!selected.length} onChange={e => {
              const upload = e.target.files?.[0];
              if (upload) void analyze(upload, courses.filter(c => selected.includes(c.id)).map(course => ({ course, saved: [] })));
            }} />
          </label>
        </fieldset> : <>
          <p className="text-sm font-medium">{file?.name}</p>
          {entries.map(entry => <section className="space-y-1 rounded-lg border p-3 text-sm" key={entry.course.id}>
            <h3 className="font-semibold">{entry.course.name}</h3>
            {entry.applied ? <p>주문 저장 완료 · 신규 {fmt(entry.sync?.addedCount ?? 0)}명 · 변경 {fmt(entry.sync?.updatedCount ?? 0)}명 · 검토 필요 {fmt(entry.sync?.reviewRequiredCount ?? 0)}건{entry.sent && " · 발송 요청 완료"}</p>
              : entry.review ? <p>주문 추가 {fmt(entry.review.counts.추가)}건 · 변경 {fmt(entry.review.counts.변경)}건 · 제외 {fmt(entry.review.counts.제외)}건</p>
              : entry.choices && <fieldset disabled={!!busy}><legend>연결할 주문항목 선택 (선택하지 않으면 건너뜁니다)</legend>
                {entry.choices.map(p => <label className="flex items-center gap-2 py-1" key={p.name}><input type="checkbox" checked={entry.products?.includes(p.name) ?? false}
                  onChange={e => patch(entry.course.id, { products: e.target.checked ? [...entry.products ?? [], p.name] : entry.products?.filter(name => name !== p.name) })} />{p.name} · {fmt(p.count)}건</label>)}</fieldset>}
            {entry.warning && <p>{entry.warning}</p>}
            {entry.error && <p className="text-destructive">{entry.error}</p>}
          </section>)}
          {overlap && <p className="text-destructive">여러 강의에 연결된 주문항목을 확인해 주세요. {overlap}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!!busy} onClick={() => { setEntries([]); setFile(undefined); setConfirmed(false); }}>강의·파일 다시 선택</Button>
            {entries.some(e => !e.applied && e.error && !e.review) && file && <Button variant="outline" disabled={!!busy} onClick={() => analyze(file, entries)}>다시 분석</Button>}
            <Button disabled={!!busy || !applicable.length || !!overlap} onClick={update}>업데이트</Button>
          </div>
          {entries.some(e => e.applied) && <section className="space-y-3">
            <h3 className="font-semibold">신규 결제자 {fmt(added.length)}명</h3>
            {added.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["이름","강의명","전화번호","옵션명","금액"].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
              <tbody>{added.map(({course,row}) => <tr key={row.id} className="border-t"><td className="p-2">{row.values.customerName}</td><td>{course.name}</td><td>{row.normalizedPhone}</td><td>{row.values.optionName}</td><td className="whitespace-nowrap">{fmt(Number(row.values.paymentAmount || 0))}원</td></tr>)}</tbody></table></div>}
            {pending.length > 0 && <div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!!busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />최종 발송 동의</label>
              <Button disabled={!!busy || !confirmed} onClick={send}>단톡방 안내문자 보내기</Button></div>}
          </section>}
        </>}
        {busy && <p role="status" className="text-sm text-muted-foreground">{busy}</p>}
      </DialogContent>
    </Dialog>
  </>;
}
