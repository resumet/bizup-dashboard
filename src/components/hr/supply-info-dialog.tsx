"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { MAX_FILE_SIZE } from "@/lib/cash-ledger/model";
import type { SupplyRequest } from "@/lib/supply-requests/types";

type Receipt = { id: string; name: string; mime_type: string };
const imageExtensions: Record<string, string | undefined> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
};

function Receipts({ requestId, uploading, setUploading }: {
  requestId: string; uploading: boolean; setUploading: (value: boolean) => void;
}) {
  const url = `/api/hr/supplies/${requestId}/receipts`;
  const [files, setFiles] = useState<Receipt[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const areaId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "영수증 목록을 불러오지 못했습니다.");
        if (!controller.signal.aborted) setFiles(result);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "영수증 목록을 불러오지 못했습니다.");
      }
    }
    void load();
    return () => controller.abort();
  }, [url, attempt]);

  async function upload(file: File) {
    if (inFlight.current || !files) return;
    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      toast("4MB 이하의 영수증을 선택해 주세요.", { tone: "error" });
      return;
    }
    inFlight.current = true;
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch(url, { method: "POST", body: form });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.id) throw new Error(result?.message || "영수증을 첨부하지 못했습니다.");
      setFiles(current => [...(current ?? []), result]);
      toast("영수증을 첨부했습니다.");
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : "영수증을 첨부하지 못했습니다.", { tone: "error" });
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  }

  const pasteImage = useEffectEvent((event: ClipboardEvent) => {
    const clipboard = event.clipboardData;
    if (!clipboard || !picker.current?.closest('[role="dialog"][data-state="open"]')) return;
    const file = Array.from(clipboard.files).find(file => file.type.startsWith("image/"))
      ?? Array.from(clipboard.items).find(item => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
    if (!file) return;
    event.preventDefault();
    const extension = imageExtensions[file.type];
    if (!extension) {
      toast("PNG, JPG, WebP 또는 GIF 이미지를 붙여넣어 주세요.", { tone: "error" });
      return;
    }
    const name = file.name || "영수증";
    const suffix = name.split(".").pop()?.toLowerCase();
    const hasExtension = name.includes(".") && (suffix === extension || (extension === "jpg" && suffix === "jpeg"));
    void upload(hasExtension ? file : new File([file], `${name}.${extension}`, { type: file.type }));
  });
  useEffect(() => {
    if (!expanded) return;
    const onPaste = (event: ClipboardEvent) => pasteImage(event);
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [expanded]);

  return <section className="grid gap-2 border-t pt-4">
    <h3 className="font-semibold">영수증</h3>
    {error ? <div role="alert" className="text-sm">{error} <Button size="sm" variant="outline" onClick={() => { setError(""); setAttempt(n => n + 1); }}>다시 시도</Button></div>
      : !files ? <p role="status" className="text-sm">불러오는 중…</p>
      : files.length ? <ul className="min-w-0 space-y-3">{files.map(file => {
        const href = `${url}?file=${file.id}`;
        return <li key={file.id} className="grid min-w-0 gap-1">
          {imageExtensions[file.mime_type] && (
            // The browser must send the user's session cookie to the private receipt endpoint.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${href}&preview=1`} alt={`영수증: ${file.name}`} loading="lazy" className="h-auto max-w-full rounded-md border" />
          )}
          <a className="w-fit break-all text-sm text-primary underline" href={href} download>{file.name}</a>
        </li>;
      })}</ul> : <p className="text-sm text-muted-foreground">첨부된 영수증이 없습니다.</p>}
    <Button type="button" variant="outline" className="justify-self-start" disabled={!files || uploading}
      aria-expanded={expanded} aria-controls={areaId} onClick={() => setExpanded(value => !value)}>
      영수증 첨부하기
    </Button>
    <div id={areaId} hidden={!expanded}>
      <button type="button" disabled={uploading} onClick={() => picker.current?.click()}
        className="grid w-full gap-1 rounded-lg border-2 border-dashed border-input p-5 text-center hover:border-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
        <span className="text-sm font-medium">{uploading ? "영수증 첨부 중…" : "클릭해서 파일 선택 또는 이미지 붙여넣기"}</span>
        <span className="text-xs text-muted-foreground">Ctrl+V 또는 ⌘V · PDF, PNG, JPG, WebP, GIF · 최대 4MB</span>
      </button>
      <input ref={picker} hidden type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.gif" disabled={!expanded || uploading}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }} />
    </div>
  </section>;
}

export function SupplyInfoDialog({ item, canEdit, canAccessReceipts, date, price, approval }: {
  item: SupplyRequest; canEdit: boolean; canAccessReceipts: boolean; date: string; price: string; approval: string;
}) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fields = [
    ["신청 날짜", date], ["신청자", item.requesterName], ["담당자", item.assigneeName || "미지정"],
    ["가격", price], ["승인 여부", approval], ["구매 여부", item.purchased ? "구매 완료" : "미구매"],
    ["신청 목적", item.purpose], ["비고", item.note || "-"],
  ];
  return <Dialog open={open} onOpenChange={value => { if (!uploading) setOpen(value); }}>
    <DialogTrigger asChild>
      <button type="button" title={item.itemName} className="block max-w-full truncate text-left font-medium text-primary underline underline-offset-2">{item.itemName}</button>
    </DialogTrigger>
    <DialogContent aria-describedby={undefined} showCloseButton={!uploading} className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle className="break-words pr-6">{item.itemName}</DialogTitle></DialogHeader>
      <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        {fields.map(([label, value]) => <div className="contents" key={label}>
          <dt className="text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd>
        </div>)}
        <dt className="text-muted-foreground">구매링크</dt>
        <dd>{item.purchaseUrl ? <a className="break-all text-primary underline" href={item.purchaseUrl} target="_blank" rel="noopener noreferrer">{item.purchaseUrl}</a> : "-"}</dd>
      </dl>
      {canAccessReceipts && <Receipts requestId={item.id} uploading={uploading} setUploading={setUploading} />}
      {canEdit && !uploading && <Button asChild variant="outline"><Link href={`/hr/supplies/${item.id}`}>신청 내용 수정</Link></Button>}
    </DialogContent>
  </Dialog>;
}
