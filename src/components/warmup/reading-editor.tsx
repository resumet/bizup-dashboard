"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { BookOpen, Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { readingPath, slugSchema, type Day, type Reading } from "@/lib/warmup/model";
import { api, message } from "./client";

const DocumentEditor = dynamic(
  () => import("@/components/course-documents/document-editor").then(m => m.CourseDocumentEditor),
  { ssr: false, loading: () => <p className="p-5">편집기를 여는 중…</p> },
);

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
      <h3 className="flex items-center gap-2 font-semibold"><BookOpen size={16}/>더 읽어볼 만한 콘텐츠</h3>
      <Button size="sm" variant="outline" disabled={saving} onClick={()=>edit()}><Plus/>글 작성</Button>
    </div>
    {readings.map(r => <div key={r.id} className="mt-2 flex items-center gap-1 border-t pt-2">
      <button type="button" className="min-w-0 flex-1 py-1 text-left font-medium text-blue-700 hover:underline [overflow-wrap:anywhere]" onClick={()=>edit(r)}>{r.title}</button>
      <Button size="sm" variant="ghost" onClick={()=>copy(r)}><Copy/>링크 복사</Button>
      <Button size="icon-sm" variant="ghost" aria-label={r.title+" 삭제"} disabled={saving} onClick={()=>remove(r)}><Trash2/></Button>
    </div>)}
    {readings.length>0&&<p className="mt-2 text-xs text-muted-foreground">게시한 글은 D-{day.n} 미션 공개 시각부터 링크로 읽을 수 있습니다.</p>}
    {article&&<Dialog open onOpenChange={open=>{
      if (!open && !saving && (!dirty || window.confirm("저장하지 않은 글 수정을 버리고 닫을까요?"))) setArticle(undefined);
    }}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[94dvh] flex-col gap-3 overflow-hidden sm:max-w-5xl" onInteractOutside={e=>e.preventDefault()}>
        <DialogTitle className="pr-8">D-{day.n} · 더 읽어볼 만한 콘텐츠</DialogTitle>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <DocumentEditor mode="guide" courseName="캠페인 초안" initialContent={article.content}
            onSavingChange={setSaving} onExitAfterSave={()=>{setSaving(false);setArticle(undefined);}}
            guide={{
              id:article.id, title:article.title, onDirtyChange:setDirty, compactTitle:true,
              uploadImage:async file=>{
                const form=new FormData();
                form.set("file",file); form.set("course",course);
                return (await api<{url:string}>("/image","POST",form)).url;
              },
              save:async (title,content)=>{
                const updated={id:article.id,title,content};
                await save(readings.some(r=>r.id===article.id)
                  ? readings.map(r=>r.id===article.id?updated:r)
                  : [...readings,updated]);
              },
            }}/>
        </div>
        <p className="text-xs text-muted-foreground">저장하면 캠페인의 다른 변경 사항도 초안에 저장됩니다. 고객 화면에는 게시 후 반영됩니다.</p>
      </DialogContent>
    </Dialog>}
  </section>;
}
