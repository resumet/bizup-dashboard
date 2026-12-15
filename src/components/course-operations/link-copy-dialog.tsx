"use client";
import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";

export function LinkCopyDialog({ paymentQr, inquiryQr, curriculumLink, curriculumLabel = "커리큘럼 안내", freeGiftLink, freeGiftShortLink, paymentGuideLink, paymentGuideShortLink, showLabel = false }: {
  curriculumLabel?: string;
  showLabel?: boolean;
  paymentQr: string; inquiryQr: string; curriculumLink: string; freeGiftLink: string; freeGiftShortLink: string; paymentGuideLink: string; paymentGuideShortLink: string;
}) {
  const [excludeGift, setExcludeGift] = useState(false);
  const links = [
    ["결제하기", paymentQr.trim()],
    ["문의하기", inquiryQr.trim()],
    [curriculumLabel, curriculumLink.trim()],
    ["결제 및 할부 안내", paymentGuideShortLink.trim() || paymentGuideLink.trim()],
  ];
  if (!excludeGift) links.push(["선물받기 (사후세일즈)", freeGiftShortLink.trim() || freeGiftLink.trim()]);
  const messages = [
    { title: "유튜브 전용 문구", text: links.map(([label, url]) => `✅ ${label} ${url}`).join("  ") },
    { title: "줌 전용 문구", text: links.map(([label, url]) => `✅ ${label}\n${url}`).join("\n\n") },
  ];
  return <Dialog><DialogTrigger asChild><Button type="button" variant="outline" size={showLabel ? "sm" : "icon-xs"} aria-label="링크 문구 복사" title="링크 문구 복사"><Copy />{showLabel && "링크문구 복사"}</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
      <DialogHeader><DialogTitle>링크 문구 복사</DialogTitle></DialogHeader>
      <div className="grid gap-5 sm:grid-cols-2">
        {messages.map(({ title, text }) => <section key={title} className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">{title}</h3>
            <Button type="button" variant="outline" size="sm" aria-label={`${title} 복사`} onClick={async () => {
              try { await navigator.clipboard.writeText(text); toast(`${title}를 복사했습니다.`); }
              catch { toast("클립보드에 접근하지 못했습니다. 문구를 선택해 직접 복사해 주세요.", { tone: "error" }); }
            }}><Copy />복사</Button>
          </div>
          <Textarea aria-label={title} readOnly value={text} rows={14} onFocus={event => event.target.select()} />
        </section>)}
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 justify-self-start text-sm">
        <input type="checkbox" checked={excludeGift} onChange={event => setExcludeGift(event.target.checked)} />
        무료선물 빼고 복사
      </label>
    </DialogContent>
  </Dialog>;
}
