"use client";

import { Copy, ExternalLink, Loader2, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

type Share = { enabled: boolean; path: string | null };

export function InstructorContractShareDialog({ contractId }: { contractId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState<Share | null>(null);
  const [loadError, setLoadError] = useState("");
  const url = share?.path && typeof window !== "undefined" ? new URL(share.path, window.location.origin).href : "";

  async function requestShare(enabled?: boolean) {
    setBusy(true);
    setLoadError("");
    try {
      const response = await fetch(`/api/contracts/${contractId}/share`, enabled === undefined
        ? { cache: "no-store" }
        : { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "계약서 공유 설정을 확인하지 못했습니다.");
      setShare(result);
      if (enabled !== undefined) toast(enabled ? "계약서를 공개했습니다." : "공유 주소를 비활성화했습니다.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "계약서 공유 설정을 확인하지 못했습니다.";
      if (enabled === undefined) setLoadError(message);
      else toast(message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("계약서 공유 주소를 복사했습니다.");
    } catch {
      toast("주소를 직접 선택해 복사해 주세요.", { tone: "error" });
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (busy) return;
      setOpen(nextOpen);
      if (nextOpen) {
        setShare(null);
        void requestShare();
      }
    }}>
      <DialogTrigger asChild><Button variant="outline" size="sm"><Share2 />외부 공개</Button></DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>계약서 외부 공개</DialogTitle>
          <DialogDescription>공개하면 주소를 받은 사람이 로그인 없이 계약서 전문을 볼 수 있습니다.</DialogDescription>
        </DialogHeader>
        {share ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <span className="text-sm font-medium" role="status">{share.enabled ? "공개 중" : "비공개"}</span>
              <Button disabled={busy} variant={share.enabled ? "outline" : "default"} onClick={() => void requestShare(!share.enabled)}>
                {busy && <Loader2 className="animate-spin" />}{share.enabled ? "비활성화하기" : "공개하기"}
              </Button>
            </div>
            {url && (
              <>
                <label className="block space-y-2 text-sm font-medium">
                  <span>공유 주소</span>
                  <Input readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
                </label>
                <DialogFooter>
                  <Button variant="outline" disabled={busy} onClick={() => void copy()}><Copy />복사</Button>
                  <Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink />열기</a></Button>
                </DialogFooter>
              </>
            )}
          </div>
        ) : loadError ? (
          <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{loadError}</p><Button variant="outline" onClick={() => void requestShare()}>다시 시도</Button></div>
        ) : <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />공유 상태를 확인하고 있습니다.</p>}
      </DialogContent>
    </Dialog>
  );
}
