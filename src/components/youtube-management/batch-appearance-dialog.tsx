"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { appearanceChannelLabel } from "@/lib/youtube-management/appearance-fees";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import type { YoutubeChannelSuggestion } from "@/lib/course-operations/types";
import { batchChannelNames, matchesBatchChannel, resolveBatchChannel, maxBatchChannels } from "@/lib/youtube-management/batch-appearances";
import { REQUEST_STATUSES, type Appearance } from "@/lib/youtube-management/model";

export function BatchAppearanceDialog({ initiallyOpen = false, rows, suggestions, disabled, busy, onSubmit }: {
  initiallyOpen?: boolean; rows: Appearance[]; suggestions: YoutubeChannelSuggestion[]; disabled: boolean; busy: boolean;
  onSubmit: (labels: string[]) => Promise<void>;
}) {
  const [open, setOpen] = useState(initiallyOpen && !disabled);
  const [selected, setSelected] = useState<string[]>([]);
  const pending = useRef(false);

  const [query, setQuery] = useState("");
  const term = query.trim();
  const options = term ? suggestions.filter(item =>
    [item.channelName, item.alias].some(value => value?.toLowerCase().includes(term.toLowerCase()))
  ).slice(0, 20).map(item => item.channelName) : [...batchChannelNames];
  if (term) options.unshift(resolveBatchChannel(term, suggestions).name);
  const selectedNames = new Set(selected.map(label => resolveBatchChannel(label, suggestions).name.replace(/\s/gu, "").toLowerCase()));

  async function submit() {
    if (pending.current || disabled || !selected.length) return;
    pending.current = true;
    try {
      await onSubmit(selected);
      toast(`${selected.length.toLocaleString("ko-KR")}개 채널을 ${REQUEST_STATUSES.requested}으로 저장했습니다.`);
      setOpen(false);
    } catch (error) { toast(error instanceof Error ? error.message : "일괄출연 신청을 저장하지 못했습니다.", { tone: "error" }); }
    finally { pending.current = false; }
  }
  return <Dialog open={open} onOpenChange={value => {
    if (pending.current) return;
    if (value) { setSelected([]); setQuery(""); }
    setOpen(value);
  }}>
    <DialogTrigger asChild><Button type="button" size="sm" variant="outline" disabled={disabled}>출연 신청</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" showCloseButton={!busy}>
      <DialogHeader><DialogTitle>출연 신청</DialogTitle></DialogHeader>
      <section aria-label="신청할 채널" className="space-y-2">
        <h3 className="text-sm font-semibold">신청할 채널</h3>
        <Input aria-label="신청할 채널명" placeholder="채널명 검색 또는 새 채널명 입력" value={query} maxLength={200} disabled={busy} onChange={event => setQuery(event.target.value)} />
        <div className="flex flex-wrap gap-2">
          {[...new Set(options)].map(label => {
            const channel = resolveBatchChannel(label, suggestions);
            const existing = rows.find(row => matchesBatchChannel(row, channel) && (row.request_status === "confirmed" || row.request_status === "requested"));
            if (selectedNames.has(channel.name.replace(/\s/gu, "").toLowerCase())) return null;
            return <Button key={label} type="button" size="sm" variant="outline" className="rounded-full" disabled={busy || !!existing || selected.length >= maxBatchChannels}
              onClick={() => { setSelected(current => [...current, label]); setQuery(""); }}>
              {appearanceChannelLabel(label)}{existing ? <span className="text-xs">{REQUEST_STATUSES[existing.request_status]}</span> : <Plus aria-hidden="true" />}
            </Button>;
          })}
        </div>
      </section>
      <section aria-label="선택한 채널" className="space-y-2 rounded-lg border bg-muted/30 p-3">
        <h3 className="text-sm font-semibold">선택한 채널 ({selected.length.toLocaleString("ko-KR")}개)</h3>
        <div className="flex flex-wrap gap-2">
          {selected.map(label => <Button key={label} type="button" size="sm" className="rounded-full" disabled={busy}
            aria-label={`${appearanceChannelLabel(label)} 선택 해제`} onClick={() => setSelected(current => current.filter(item => item !== label))}>
            {appearanceChannelLabel(label)}<X aria-hidden="true" />
          </Button>)}
          {!selected.length && <p className="text-sm text-muted-foreground">신청할 채널을 선택해 주세요.</p>}
        </div>
      </section>
      <p className="text-xs text-muted-foreground">한 번에 최대 {maxBatchChannels}개까지 {REQUEST_STATUSES.requested}으로 등록합니다. 채널에는 별도로 연락해 주세요.</p>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>취소</Button>
        <Button type="button" disabled={disabled || !selected.length} onClick={() => void submit()}>{busy ? "저장 중…" : "신청 등록"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
