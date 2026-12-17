"use client";

import { useEffect, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { shareFields, type SharedChannel } from "@/lib/youtube-management/channel-share";

export function ChannelShareDialog({ courseId }: { courseId: string }) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [channels, setChannels] = useState<SharedChannel[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/youtube-management/${courseId}/channel-share`, { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "채널 정보를 불러오지 못했습니다.");
        if (!controller.signal.aborted) setChannels(body.channels);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "채널 정보를 불러오지 못했습니다.");
      }
    }
    void load();
    return () => controller.abort();
  }, [open, attempt, courseId]);

  async function copy() {
    if (!channels?.length) return;
    try {
      const text = channels.map((channel, index) => {
        const [name, ...details] = shareFields(channel);
        return [
          `${index + 1}. ${name[0]}: ${name[1]}`,
          ...details.map(([label, value]) => `- ${label}: ${value}`),
        ].join("\n");
      }).join("\n\n");
      await navigator.clipboard.writeText(text);
      toast("출연 채널 정보를 복사했습니다.");
    } catch { toast("채널 정보를 복사하지 못했습니다.", { tone: "error" }); }
  }
  return <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) { setChannels(null); setError(""); } }}>
    <DialogTrigger asChild><Button size="sm" variant="outline"><Share2 />출연 채널 정보 공유하기</Button></DialogTrigger>
    <DialogContent className="grid max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-xl">
      <DialogHeader><DialogTitle>출연 채널 정보 공유하기</DialogTitle>
        <DialogDescription>요청완료/검토중·출연 확정·출연 불가 채널을 표시합니다. 최근 5개 영상 통계는 채널 관리에 저장된 공개 일반 영상 기준입니다.</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 space-y-3 overflow-y-auto">
        {error ? <div role="alert" className="space-y-2"><p>{error}</p><Button variant="outline" onClick={() => { setError(""); setAttempt(n => n + 1); }}>다시 시도</Button></div>
          : channels === null ? <p role="status">채널 정보를 불러오는 중입니다.</p>
          : !channels.length ? <p>출연을 신청한 채널이 없습니다.</p>
          : channels.map((channel, index) => <dl key={index} className="space-y-2 rounded-lg border p-4 text-sm">
            {shareFields(channel).map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3">
              <dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium [overflow-wrap:anywhere]">{value}</dd>
            </div>)}
          </dl>)}
      </div>
      <DialogFooter><DialogClose asChild><Button variant="outline">닫기</Button></DialogClose>
        <Button disabled={!channels?.length} onClick={() => void copy()}><Copy />복사하기</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
