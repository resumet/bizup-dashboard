"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { needsRefundAccount, refundProcessingForm, refundTypes } from "@/lib/jobs/refund-processing";
import type { RosterRow } from "@/lib/jobs/types";

export function RefundProcessingDialog({ jobId, row, onClose, onSaved }: {
  jobId: string;
  row: RosterRow;
  onClose: () => void;
  onSaved: (id: string, values: RosterRow["values"]) => void;
}) {
  const [details, setDetails] = useState(() => refundProcessingForm(row.values.refundProcessing));
  const needsAccount = needsRefundAccount(details.refundType);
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
          refundedAt: row.values.refundedAt, expected: row.values.refundProcessing ?? null,
          details: needsAccount ? details : { ...details, bank: "", accountNumber: "" },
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
            <Input id="refund-processing-reason" maxLength={2000} value={details.reason} onChange={e => setDetails({ ...details, reason: e.target.value })} />
          </div>
          <label className="grid gap-1.5">환불타입
            <select className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              value={details.refundType} required={Boolean(details.reason.trim() || details.date)}
              onChange={e => setDetails({ ...details, refundType: e.target.value as typeof details.refundType })}>
              <option value="">선택해 주세요</option>
              {Object.entries(refundTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {needsAccount && <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5">입금은행
              <Input required maxLength={100} pattern=".*\S.*" value={details.bank} onChange={e => setDetails({ ...details, bank: e.target.value })} />
            </label>
            <label className="grid gap-1.5">계좌번호
              <Input required type="text" inputMode="numeric" maxLength={50} autoComplete="off"
                pattern="(?=.*[0-9])[0-9 \-]+" title="숫자, 공백, 하이픈을 입력할 수 있습니다."
                value={details.accountNumber} onChange={e => setDetails({ ...details, accountNumber: e.target.value })} />
            </label>
          </div>}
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
