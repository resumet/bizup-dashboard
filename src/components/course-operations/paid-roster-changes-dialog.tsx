"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isDefaultRosterChange, summarizePaidRosterChanges, type RosterPreview } from "@/lib/course-orders/reconcile-roster";
import { toast } from "@/components/ui/toast";

const money = (value: number) => `${value.toLocaleString("ko-KR")}원`;

export function PaidRosterChangesDialog({ preview, onApply, onClose }: {
  preview: RosterPreview; onApply: (selectedIds: string[]) => Promise<void>; onClose: () => void;
}) {
  const [selected, setSelected] = useState(() => new Set(
    preview.changes
      .filter(isDefaultRosterChange)
      .map((change) => change.id),
  ));
  const [saving, setSaving] = useState(false);
  async function apply() {
    setSaving(true);
    try { await onApply([...selected]); }
    catch (reason) { toast(reason instanceof Error ? reason.message : "반영하지 못했습니다.", { tone: "error" }); }
    finally { setSaving(false); }
  }
  const summary = summarizePaidRosterChanges(preview.changes);
  const selectedRemovals = preview.changes.filter(c => c.kind === "remove" && c.exclusionReason !== "refund" && selected.has(c.id)).length;
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-3xl" showCloseButton={!saving} aria-describedby={undefined}>
      <DialogHeader className="shrink-0 pr-6">
        <DialogTitle>유료수강생 변경 미리보기</DialogTitle>
      </DialogHeader>
      <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">신규 {summary.addedCount.toLocaleString("ko-KR")}건 · 변경 {summary.updatedCount.toLocaleString("ko-KR")}건 · 환불 {summary.refundedCount.toLocaleString("ko-KR")}건 · 제외 후보 {(summary.removedCount - summary.refundedCount).toLocaleString("ko-KR")}건 · 변경 없음 {preview.unchangedCount.toLocaleString("ko-KR")}건 · 확인 필요 {preview.conflicts.length.toLocaleString("ko-KR")}건</p>
          {preview.changes.some(c => c.kind !== "remove") && <Button size="sm" variant="outline" disabled={saving} onClick={() => setSelected(current => {
            const selectable = preview.changes.filter(c => c.kind !== "remove");
            const all = selectable.every(c => current.has(c.id));
            const next = new Set(current);
            for (const item of selectable) { if (all) next.delete(item.id); else next.add(item.id); }
            return next;
          })}>신규·변경 전체 선택/해제</Button>}
        </div>
        <p className="text-sm text-muted-foreground">신규·변경과 확인된 환불은 기본 선택됩니다. 환불을 반영하면 유료수강생 탭의 환불자 명단에 표시됩니다.</p>
        {preview.changes.map(change => {
          const refund = change.kind === "remove" && change.exclusionReason === "refund";
          const label = refund ? "환불자 명단 반영" : change.kind === "remove" ? "명단 제외 승인" : change.kind === "add" ? "신규 추가" : change.kind === "merge" ? "기존 명단 갱신·중복 정리" : "변경 반영";
          return <section key={change.id} className="space-y-3 rounded-lg border p-3" aria-label={`${change.name} 변경 항목`}>
          <label className="flex cursor-pointer items-start gap-3">
            <Checkbox className="mt-1" aria-label={`${change.name} ${label}`} checked={selected.has(change.id)} disabled={saving} onCheckedChange={checked => setSelected(current => {
              const next = new Set(current); if (checked === true) next.add(change.id); else next.delete(change.id); return next;
            })} />
            <span className="min-w-0"><strong>{change.name || "이름 없음"}</strong> <span className="text-xs text-muted-foreground">{change.phone} · {label}</span></span>
          </label>
          <p className="break-words text-sm leading-relaxed">{change.reason}</p>
          {change.kind === "remove" ? change.before && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">기존 옵션 {change.before.optionName || "없음"} · 기존 결제금액 {money(change.before.paymentAmount)}</p> : <dl className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-md bg-muted p-3 text-sm">
            {change.after.productName !== undefined && <><dt className="text-muted-foreground">주문항목</dt><dd className="break-words">{change.before ? `${change.before.productName || "기록 없음"} → ` : ""}<strong>{change.after.productName || "없음"}</strong>{change.before?.productName === change.after.productName && <span className="ml-2 text-xs text-muted-foreground">동일</span>}</dd></>}
            <dt className="text-muted-foreground">결제금액</dt><dd className="break-words tabular-nums">{change.before ? `${money(change.before.paymentAmount)} → ` : ""}<strong>{money(change.after.paymentAmount)}</strong>{change.before?.paymentAmount === change.after.paymentAmount && <span className="ml-2 text-xs text-muted-foreground">동일</span>}</dd>
            <dt className="text-muted-foreground">옵션명</dt><dd className="break-words">{change.before ? `${change.before.optionName || "없음"} → ` : ""}<strong>{change.after.optionName || "없음"}</strong>{change.before?.optionName === change.after.optionName && <span className="ml-2 text-xs text-muted-foreground">동일</span>}</dd>
          </dl>}
        </section>; })}
        {preview.conflicts.map((conflict, index) => <div key={index} className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><strong>{conflict.name} · 확인 필요</strong><p className="mt-1">{conflict.reason}</p></div>)}
        {!preview.changes.length && <p className="py-4 text-center text-sm text-muted-foreground">자동으로 반영할 변경 사항이 없습니다.</p>}
      </div>
      <DialogFooter className="shrink-0">
        <Button variant="outline" disabled={saving} onClick={onClose}>닫기</Button>
        <Button disabled={saving || !selected.size} onClick={() => void apply()}>{saving ? "반영 중…" : `선택한 ${selected.size.toLocaleString("ko-KR")}건 승인·반영${selectedRemovals ? ` (제외 ${selectedRemovals.toLocaleString("ko-KR")}명)` : ""}`}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
