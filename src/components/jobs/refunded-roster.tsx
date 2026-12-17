"use client";

import { useRef, useState } from "react";
import { RefundProcessingDialog } from "./refund-processing-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { formatPhone, matchesRosterPhone } from "@/lib/jobs/filter";
import { rosterRecipient } from "@/lib/jobs/linked-student";
import { formatRefundDate, refundAmount, refundDate, refundFraction } from "@/lib/jobs/refund";
import type { RosterRow } from "@/lib/jobs/types";
import { PreviousPaidStudentDialog } from "./previous-paid-student-dialog";

type RefundedRow = RosterRow & { sourceJobId?: string; sourceJobName?: string };

function actualStudent(row: RefundedRow) {
  const recipient = rosterRecipient(row);
  if (row.values.refundSource) return recipient;
  return { name: row.values.refundStudentName ?? recipient.name, phone: row.values.refundStudentPhone ?? recipient.phone };
}

export function RefundedRoster({ rows, courseId, jobId, onRowSaved, initialRowId }: {
  initialRowId?: string;
  rows: RefundedRow[];
  courseId: string;
  jobId?: string;
  onRowSaved: (id: string, values: RosterRow["values"]) => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(() => initialRowId ? Math.max(1, Math.ceil((rows.findIndex(row => row.id === initialRowId) + 1) / 50)) : 1);
  const [editing, setEditing] = useState<RefundedRow | null>(null);
  const [target, setTarget] = useState<RefundedRow | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const keyword = query.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    const student = actualStudent(row);
    return [row.values.customerName, student.name, row.values.email, row.sourceJobName, row.normalizedPhone, student.phone]
      .some(value => value?.toLowerCase().includes(keyword))
      || matchesRosterPhone(keyword, row.normalizedPhone, student.phone);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / 50));
  const current = Math.min(page, pages);

  async function restore() {
    if (!target || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const response = await fetch(`/api/jobs/${target.sourceJobId ?? jobId}/enrollments/${target.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true, refundedAt: refundDate(target.values) }),
      });
      const result = await response.json();
      if (!response.ok || !result.enrollment) throw new Error(result.message || "결제자로 복원하지 못했습니다.");
      toast("결제자 명단으로 복원했습니다.");
      onRowSaved(target.id, result.enrollment.values);
      setTarget(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "결제자로 복원하지 못했습니다.", { tone: "error" });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <details className="rounded-lg border bg-muted/30 p-4">
    <summary className="cursor-pointer font-semibold">환불자 명단 · {rows.length.toLocaleString("ko-KR")}명</summary>
    <Input className="my-3" aria-label="환불자 검색" placeholder="결제자·실수강생 이름, 전화번호, 이메일, 명단명 검색" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
    <Table><TableHeader><TableRow>{["결제자명", "결제자 전화번호", "실수강생명", "실수강생 전화번호", "이메일", "명단", "옵션", "환불금액", "환불 기록일", "환불날짜", "비고", "환불 정보", "복원"].map((label) => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{filtered.slice((current - 1) * 50, current * 50).map((row) => {
        const student = actualStudent(row);
        return <TableRow key={row.id} id={`enrollment-${row.id}`} className={row.id === initialRowId ? "bg-sky-100 dark:bg-sky-950" : undefined}>
          <TableCell><span className="inline-flex items-center gap-1">{row.values.customerName || "-"}{courseId && <PreviousPaidStudentDialog courseId={courseId} name={row.values.customerName} phone={row.normalizedPhone} email={row.values.email} />}</span></TableCell><TableCell>{formatPhone(row.normalizedPhone)}</TableCell>
          <TableCell>{student.name || "-"}</TableCell><TableCell>{formatPhone(student.phone || "") || "-"}</TableCell>
          <TableCell>{row.values.email || "-"}</TableCell><TableCell>{row.sourceJobName || row.values.courseName || "-"}</TableCell>
          <TableCell>{row.values.optionName || "-"}</TableCell><TableCell>{refundAmountLabel(row.values)}</TableCell>
          <TableCell>{formatRefundDate(row.values)}</TableCell><TableCell>{row.values.refundProcessing?.date || "—"}</TableCell><TableCell>{row.memo || "-"}</TableCell>
          <TableCell><Button type="button" variant="outline" size="sm" onClick={() => setEditing(row)}>정보입력</Button></TableCell>
          <TableCell><Button type="button" variant="outline" size="sm" onClick={() => setTarget(row)}>결제자로 복원</Button></TableCell>
        </TableRow>;
      })}</TableBody></Table>
    {!filtered.length ? <p className="py-4 text-sm text-muted-foreground">조회할 환불자가 없습니다.</p> : null}
    {pages > 1 ? <div className="mt-3 flex items-center gap-3"><Button variant="outline" disabled={current === 1} onClick={() => setPage(current - 1)}>이전</Button><span>{current.toLocaleString("ko-KR")} / {pages.toLocaleString("ko-KR")}</span><Button variant="outline" disabled={current === pages} onClick={() => setPage(current + 1)}>다음</Button></div> : null}
    {editing && (editing.sourceJobId ?? jobId) && <RefundProcessingDialog
      jobId={(editing.sourceJobId ?? jobId)!} row={editing}
      onSaved={onRowSaved} onClose={() => setEditing(null)}
    />}
    <AlertDialog open={Boolean(target)} onOpenChange={open => { if (!open && !inFlight.current) setTarget(null); }}>
      <AlertDialogContent><AlertDialogHeader>
        <AlertDialogTitle>결제자 명단으로 복원할까요?</AlertDialogTitle>
        <AlertDialogDescription>{target?.values.customerName}님의 선택한 수강 내역을 결제자 명단으로 옮깁니다. 추가 결제는 발생하지 않습니다.</AlertDialogDescription>
      </AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={saving}>취소</AlertDialogCancel>
        <Button disabled={saving} onClick={restore}>{saving ? "복원 중…" : "복원"}</Button>
      </AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </details>;
}

function refundAmountLabel(values: RosterRow["values"]) {
  const amount = refundAmount(values);
  const fraction = refundFraction(values);
  return amount === null ? "-" : `${amount.toLocaleString("ko-KR")}원${fraction ? ` (${fraction})` : ""}`;
}
