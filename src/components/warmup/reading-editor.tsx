"use client";

import {readingReady} from "@/lib/warmup/model";
import { ProductionEditor } from "@/components/course-documents/production-editor";
import { useState } from "react";
import { BookOpen, Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { readingPath, slugSchema, type Day, type Reading } from "@/lib/warmup/model";
import { message } from "./client";

type Props = {
  day: Day;
  course: string;
  slug: string;
  origin: string;
  save: (readings: Reading[]) => Promise<void>;
};

export function ReadingEditor({ day, course, slug, origin, save }: Props) {
  const readings = day.readings ?? [];
  const [article, setArticle] = useState<Reading>();
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  function edit(reading?: Reading) {
    if (!slugSchema.safeParse(slug).success) {
      toast("캠페인 공개 주소를 먼저 입력해 주세요.", {tone:"info"});
      return;
    }
    setDirty(false);
    setArticle(reading ?? { id:crypto.randomUUID(), title:"", content:[] });
  }

  async function remove(reading: Reading) {
    if (!window.confirm("‘"+reading.title+"’ 글을 초안에서 삭제할까요? 다시 게시하면 기존 링크도 닫힙니다.")) return;
    setSaving(true);
    try {
      await save(readings.filter(r => r.id !== reading.id));
      toast("글을 삭제하고 캠페인 초안을 저장했습니다.");
    } catch (e) { toast(message(e), {tone:"error"}); }
    finally { setSaving(false); }
  }

  async function copy(reading: Reading) {
    try {
      await navigator.clipboard.writeText(origin + readingPath(slug, reading.id));
      toast("글 링크를 복사했습니다.");
    } catch { toast("링크를 복사하지 못했습니다.", {tone:"error"}); }
  }

  return <section className="rounded-xl border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 font-semibold"><BookOpen size={16}/>추천 읽을거리</h3>
      <Button size="sm" variant="outline" disabled={saving} onClick={()=>edit()}><Plus/>글 작성</Button>
    </div>
    {readings.map(r => <div key={r.id} className="mt-2 flex items-center gap-1 border-t pt-2">
      <button type="button" className="min-w-0 flex-1 py-1 text-left font-medium text-blue-700 hover:underline [overflow-wrap:anywhere]" onClick={()=>edit(r)}>{r.title}{!readingReady(r)&&" (본문 미작성)"}</button>
      <Button size="sm" variant="ghost" onClick={()=>copy(r)}><Copy/>링크 복사</Button>
      <Button size="icon-sm" variant="ghost" aria-label={r.title+" 삭제"} disabled={saving} onClick={()=>remove(r)}><Trash2/></Button>
    </div>)}
    {readings.length>0&&<p className="mt-2 text-xs text-muted-foreground">게시한 글은 D-{day.n} 미션 공개 시각부터 링크로 읽을 수 있습니다.</p>}
    {article&&<Dialog open onOpenChange={open=>{
      if (!open && !saving && (!dirty || window.confirm("저장하지 않은 글 수정을 버리고 닫을까요?"))) setArticle(undefined);
    }}>
      <DialogContent aria-describedby={undefined} className="campaign-reading flex h-[94dvh] min-w-0 flex-col gap-3 overflow-hidden p-3 sm:max-w-5xl sm:p-5" onInteractOutside={e=>e.preventDefault()}
        onEscapeKeyDown={e=>{if(document.querySelector(".tt-modal[open]"))e.preventDefault()}}>
        <DialogTitle className="pr-8">D-{day.n} · 추천 읽을거리</DialogTitle>
        <ProductionEditor key={article.id} mode="campaign" course={course} article={article}
          readings={readings} save={save} onDirty={setDirty} onBusy={setSaving}
          onSaved={()=>{setSaving(false);setArticle(undefined);}} />
      </DialogContent>
    </Dialog>}
  </section>;
}
