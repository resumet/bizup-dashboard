"use client";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

export type ShareState = { token: string; enabled: boolean; revision: number };
type ShareAction = "open" | "close" | "stop";

export function PublicInputShareDialog({ endpoint, publicPath, triggerLabel = "공개 입력 페이지", dialogTitle = "공개 입력 페이지", addressLabel = "공개 입력 주소", description, token, enabled, revision, defaultOpen = false }: ShareState & {
  endpoint: string; publicPath: string; triggerLabel?: string; dialogTitle?: string; addressLabel?: string; description: string; defaultOpen?: boolean;
}) {
  const urlId = useId();
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [confirmStop, setConfirmStop] = useState(false);
  const [updated, setUpdated] = useState<ShareState | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const share = updated && updated.revision > revision ? updated : { token, enabled, revision };
  const path = `${publicPath}/${share.token}`;
  const url = typeof window === "undefined" ? path : new URL(path, window.location.origin).href;

  async function change(action: ShareAction) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, revision: share.revision }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) router.refresh();
        throw new Error(result.message || "공유 설정을 변경하지 못했습니다.");
      }
      setUpdated(result);
      setConfirmStop(false);
      const notices = { open: "공개 링크를 활성화했습니다.", close: "공개 링크를 비활성화했습니다.",
        stop: "공유를 중지했습니다." };
      toast(notices[action]);
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "공유 설정을 변경하지 못했습니다.", { tone: "error" });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("공개 링크를 복사했습니다.");
    } catch {
      toast("주소를 직접 선택해 복사해 주세요.", { tone: "error" });
    }
  }

  return <Dialog open={open} onOpenChange={next => {
    if (pending.current) return;
    setOpen(next);
    setConfirmStop(false);
  }}>
    <DialogTrigger asChild><Button size="sm">{triggerLabel}</Button></DialogTrigger>
    <DialogContent className="sm:max-w-lg" aria-busy={busy}>
      <DialogHeader>
        <DialogTitle>{dialogTitle}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
        <strong role="status">{share.enabled ? "공유 중" : "비활성"}</strong>
        <Button variant="outline" disabled={busy || confirmStop} onClick={() => void change(share.enabled ? "close" : "open")}>
          {share.enabled ? "비활성화" : "활성화"}
        </Button>
      </div>
      <div className="space-y-2">
        <Label htmlFor={urlId}>{addressLabel}</Label>
        <Input id={urlId} readOnly value={share.enabled ? url : ""} placeholder="활성화하면 주소가 표시됩니다." onFocus={event => event.target.select()} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!share.enabled || busy || confirmStop} onClick={copy}>복사</Button>
          {share.enabled && !busy && !confirmStop
            ? <Button variant="outline" asChild><a href={path} target="_blank" rel="noopener noreferrer">새 창에서 열기</a></Button>
            : <Button variant="outline" disabled>새 창에서 열기</Button>}
        </div>
      </div>
      {confirmStop ? <div className="space-y-3 rounded-lg border p-3">
        <p className="text-sm">공유를 중지할까요? 다시 활성화해도 이전 주소로는 접근할 수 없습니다.</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setConfirmStop(false)}>취소</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void change("stop")}>공유 중지 확인</Button>
        </div>
      </div> : <DialogFooter>
        <Button variant="destructive" disabled={busy || !share.token} onClick={() => setConfirmStop(true)}>공유 중지</Button>
        <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>닫기</Button>
      </DialogFooter>}
    </DialogContent>
  </Dialog>;
}
