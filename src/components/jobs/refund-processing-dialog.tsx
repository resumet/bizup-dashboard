"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { emptyRefundProcessing } from "@/lib/jobs/refund-processing";
import type { RosterRow } from "@/lib/jobs/types";

export function RefundProcessingDialog({ jobId, row, onClose, onSaved }: {
  jobId: string;
  row: RosterRow;
  onClose: () => void;
  onSaved: (id: string, values: RosterRow["values"]) => void;
}) {
  const [details, setDetails] = useState(row.values.refundProcessing ?? emptyRefundProcessing);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const response = await fetch(`/api/jobs/${jobId}/enrollments/${row.id}/refund-processing`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          refundedAt: row.values.refundedAt, expected: row.values.refundProcessing ?? null, details,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.values) throw new Error(result.message || "환불 정보를 저장하지 못했습니다.");
      toast("환불 정보를 저장했습니다.");
      onSaved(row.id, result.values);
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : "환불 정보를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !inFlight.current) onClose(); }}>
    <DialogContent aria-describedby={undefined} className="sm:max-w-md">
      <DialogHeader><DialogTitle>{row.values.customerName} 환불 정보</DialogTitle></DialogHeader>
      <form className="grid gap-4" onSubmit={save}>
        <fieldset disabled={saving} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="refund-processing-reason">환불 사유</label>
            <Textarea id="refund-processing-reason" maxLength={2000} value={details.reason} onChange={e => setDetails({ ...details, reason: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5">환불 수단
              <Input maxLength={100} placeholder="예: 계좌이체" value={details.method} onChange={e => setDetails({ ...details, method: e.target.value })} />
            </label>
            <label className="grid gap-1.5">입금은행
              <Input maxLength={100} value={details.bank} onChange={e => setDetails({ ...details, bank: e.target.value })} />
            </label>
          </div>
          <label className="grid gap-1.5">환불날짜
            <Input type="date" value={details.date} onChange={e => setDetails({ ...details, date: e.target.value })} />
          </label>
        </fieldset>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>취소</Button>
          <Button type="submit" disabled={saving}>{saving ? "저장 중…" : "저장"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
