"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { slotLabel } from "@/lib/course-ad-landings/schedule";

const status = { preparing: "등록 중", reserved: "슝 접수", checking: "확인 중", done: "처리 완료", failed: "실패", unknown: "확인 필요", cancelled: "취소" };
type Key = { slot: string; channel: string };
type Results = {
  counts: (Key & { pending: number })[];
  history: (Key & { state: keyof typeof status; due_at: string; recipients: number; sent: number; failed: number; group_id: string | null; template_error: string | null })[];
  more: boolean;
};
const label = (row: Key) => slotLabel(row.slot) + (row.channel === "alimtalk" ? " 알림톡" : " 문자");
const count = (n: number) => n.toLocaleString("ko-KR") + "명";
export function NotificationHistory({ courseId }: { courseId: string }) {
  const [data, setData] = useState<Results | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  async function load(start: number) {
    setBusy(true);
    try {
      const r = await fetch(`/api/course-operations/${courseId}/ad-landings/notifications?offset=${start}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setData(await r.json());
      setOffset(start);
    } catch { toast("예약 내역을 불러오지 못했습니다.", { tone: "error" }); }
    finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" disabled={busy} className="ml-auto" onClick={() => load(0)}>예약 내역</Button>
    <Dialog open={!!data} onOpenChange={open => { if (!open) setData(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-auto sm:max-w-3xl" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>예약 발송 내역</DialogTitle></DialogHeader>
        <h3 className="font-semibold">슝 접수 전</h3>
        <div className="flex flex-wrap gap-2 text-sm">{data?.counts.map(r => <span className="rounded-md bg-muted px-3 py-2" key={label(r)}>{label(r)} · {count(r.pending)}</span>)}
          {!data?.counts.length && "대기 중인 신청자가 없습니다."}</div>
        <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
          <thead><tr>{["예약 시각 (한국)", "구분", "상태", "대상", "발송", "실패"].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
          <tbody>{data?.history.map((r,i) => <tr className="border-t" key={i}>
            <td className="p-2">{new Date(r.due_at).toLocaleString("ko-KR", { timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"short" })}</td>
            <td className="p-2">{label(r)}</td><td className="p-2">{status[r.state]}{r.group_id && <div className="text-xs text-muted-foreground">{r.group_id}</div>}
              {r.template_error && <div className="w-52 whitespace-normal text-xs text-destructive">{r.template_error}</div>}</td>
            {[r.recipients,r.sent,r.failed].map((n,j) => <td className="p-2" key={j}>{count(n)}</td>)}</tr>)}</tbody>
        </table></div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy || !offset} onClick={() => load(offset-25)}>이전</Button>
          <Button variant="outline" disabled={busy} onClick={() => load(offset)}>새로고침</Button>
          <Button variant="outline" disabled={busy || !data?.more} onClick={() => load(offset+25)}>다음</Button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
