"use client";

import { useEffect, useState, type ReactNode } from "react";
import { GuideHtmlFrame } from "./guide-html-frame";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { guideHtmlLimit } from "@/lib/guide-pages/input";

export function HtmlGuideEditor({ initialTitle, initialHtml, cardDirty, save, children }: {
  initialTitle: string; initialHtml: string; cardDirty: boolean;
  save: (title: string, html: string) => Promise<void>; children: ReactNode;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [html, setHtml] = useState(initialHtml);
  const [saved, setSaved] = useState({ title: initialTitle, html: initialHtml });
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = cardDirty || saved.title !== title || saved.html !== html;
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function submit() {
    if (!title.trim() || !html.trim()) {
      toast(!title.trim() ? "문서 제목을 입력해 주세요." : "HTML 본문을 입력해 주세요.", { tone: "error" });
      return;
    }
    setSaving(true);
    try {
      await save(title.trim(), html);
      setSaved({ title, html });
      toast("저장했습니다.");
    } catch (error) { toast(error instanceof Error ? error.message : "문서를 저장하지 못했습니다.", { tone: "error" }); }
    finally { setSaving(false); }
  }
  return <div className="grid items-start gap-5 @min-[46rem]:grid-cols-[minmax(0,1fr)_18rem]">
    <section className="min-w-0 space-y-5 rounded-xl border bg-background p-5">
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => setPreview(!preview)}>{preview ? "HTML 편집" : "미리보기"}</Button>
        <Button type="button" disabled={saving || !dirty} onClick={() => void submit()}>{saving ? "저장 중…" : "저장"}</Button>
      </div>
      {preview ? <>
        <h2 className="break-words text-4xl font-bold">{title || "제목 없음"}</h2>
        <GuideHtmlFrame html={html} title="HTML 본문 미리보기" className="h-[70dvh] w-full border-0 bg-white" />
      </> : <>
        <textarea rows={1} aria-label="문서 제목" placeholder="문서 제목" maxLength={200} value={title}
          onChange={event => setTitle(event.target.value.replace(/[\r\n]+/gu, " "))}
          className="block field-sizing-content w-full resize-none bg-transparent text-[4.375rem] leading-tight font-bold tracking-tight" />
        <Label htmlFor="guide-html">HTML 소스</Label>
        <Textarea id="guide-html" dir="ltr" spellCheck={false} value={html} maxLength={guideHtmlLimit}
          onChange={event => setHtml(event.target.value)} className="min-h-96 font-mono" />
      </>}
    </section>
    {children}
  </div>;
}
