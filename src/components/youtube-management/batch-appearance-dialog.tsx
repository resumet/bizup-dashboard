"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import type { YoutubeChannelSuggestion } from "@/lib/course-operations/types";
import { batchChannelNames, matchesBatchChannel, resolveBatchChannel, type BatchChannelName } from "@/lib/youtube-management/batch-appearances";
import { REQUEST_STATUSES, type Appearance } from "@/lib/youtube-management/model";

export function BatchAppearanceDialog({ rows, suggestions, disabled, busy, onSubmit }: {
  rows: Appearance[]; suggestions: YoutubeChannelSuggestion[]; disabled: boolean; busy: boolean;
  onSubmit: (labels: BatchChannelName[]) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<BatchChannelName[]>([]);
  const pending = useRef(false);

  async function submit() {
    if (pending.current || disabled || !selected.length) return;
    pending.current = true;
    try {
      await onSubmit(selected);
      toast(`${selected.length.toLocaleString("ko-KR")}개 채널을 요청완료로 저장했습니다.`);
      setOpen(false);
    } catch (error) { toast(error instanceof Error ? error.message : "일괄출연 신청을 저장하지 못했습니다.", { tone: "error" }); }
    finally { pending.current = false; }
  }
  return <Dialog open={open} onOpenChange={value => {
    if (pending.current) return;
    if (value) setSelected([]);
    setOpen(value);
  }}>
    <DialogTrigger asChild><Button type="button" size="sm" variant="outline" disabled={disabled}>일괄출연 신청</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" showCloseButton={!busy}>
      <DialogHeader><DialogTitle>일괄출연 신청</DialogTitle></DialogHeader>
      <section aria-label="신청할 채널" className="space-y-2">
        <h3 className="text-sm font-semibold">신청할 채널</h3>
        <div className="flex flex-wrap gap-2">
          {batchChannelNames.filter(label => !selected.includes(label)).map(label => {
            const channel = resolveBatchChannel(label, suggestions);
            const existing = rows.find(row => matchesBatchChannel(row, channel) && (row.request_status === "confirmed" || row.request_status === "requested"));
            return <Button key={label} type="button" size="sm" variant="outline" className="rounded-full" disabled={busy || !!existing}
              onClick={() => setSelected(current => [...current, label])}>
              {label}{existing ? <span className="text-xs">{REQUEST_STATUSES[existing.request_status]}</span> : <Plus aria-hidden="true" />}
            </Button>;
          })}
        </div>
      </section>
      <section aria-label="선택한 채널" className="space-y-2 rounded-lg border bg-muted/30 p-3">
        <h3 className="text-sm font-semibold">선택한 채널 ({selected.length.toLocaleString("ko-KR")}개)</h3>
        <div className="flex flex-wrap gap-2">
          {selected.map(label => <Button key={label} type="button" size="sm" className="rounded-full" disabled={busy}
            aria-label={`${label} 선택 해제`} onClick={() => setSelected(current => current.filter(item => item !== label))}>
            {label}<X aria-hidden="true" />
          </Button>)}
          {!selected.length && <p className="text-sm text-muted-foreground">신청할 채널을 선택해 주세요.</p>}
        </div>
      </section>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>취소</Button>
        <Button type="button" disabled={disabled || !selected.length} onClick={() => void submit()}>{busy ? "저장 중…" : "입력 완료"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
