"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { phraseFields, variableError, type PhraseTemplate } from "@/lib/course-phrases/model";

export function CoursePhraseActions({ selected }: { selected?: PhraseTemplate }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"add" | "edit" | "delete" | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const invalid = variableError(body);

  function open(mode: "add" | "edit" | "delete") {
    setTitle(mode === "add" ? "" : selected?.title ?? "");
    setBody(mode === "add" ? "" : selected?.body ?? "");
    setDialog(mode);
  }

  function insertVariable(name: string) {
    const field = bodyInput.current;
    if (!field) return;
    const token = `#{${name}}`;
    const start = field.selectionStart;
    const next = body.slice(0, start) + token + body.slice(field.selectionEnd);
    if (next.length > 20000) return;
    setBody(next);
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + token.length, start + token.length); });
  }

  async function save() {
    if (!dialog || busy) return;
    setBusy(true);
    try {
      const method = dialog === "add" ? "POST" : dialog === "edit" ? "PATCH" : "DELETE";
      const key = dialog === "add" ? {} : { id: selected?.id, revision: selected?.revision };
      const response = await fetch("/api/course-phrases", {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(dialog === "delete" ? key : { ...key, title, body }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "문구 변경사항을 저장하지 못했습니다.");
      const saved: PhraseTemplate = data.template;
      toast(dialog === "delete" ? "문구를 삭제했습니다." : "문구를 저장했습니다.");
      setDialog(null);
      if (dialog === "add") router.push(`/services/tools/links/phrases/${saved.id}`);
      if (dialog === "delete") router.replace("/services/tools/links/phrases");
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "다시 시도해 주세요.", { tone: "error" });
    } finally { setBusy(false); }
  }

  return <>
    {selected ? <div className="flex gap-2">
      <Button size="sm" variant="outline" onClick={() => open("edit")}>문구 수정</Button>
      <Button size="sm" variant="outline" className="text-destructive" onClick={() => open("delete")}>삭제</Button>
    </div> : <Button size="sm" onClick={() => open("add")}><Plus />문구 추가</Button>}
    <Dialog open={dialog !== null} onOpenChange={value => { if (!value && !busy) setDialog(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" aria-describedby={dialog === "delete" ? "phrase-delete" : undefined}>
        <DialogHeader><DialogTitle>{dialog === "delete" ? "문구 삭제" : dialog === "edit" ? "문구 수정" : "문구 추가"}</DialogTitle></DialogHeader>
        <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void save(); }}>
          {dialog === "delete" ? <DialogDescription id="phrase-delete">‘{selected?.title}’ 문구를 공통 목록에서 삭제할까요?</DialogDescription>
            : <>
              <div className="grid gap-2"><Label htmlFor="phrase-title">문구 이름</Label>
                <Input id="phrase-title" maxLength={120} value={title} disabled={busy} onChange={event => setTitle(event.target.value)} /></div>
              <div className="grid gap-2"><Label htmlFor="phrase-body">본문</Label>
                <Textarea id="phrase-body" ref={bodyInput} className="min-h-40" maxLength={20000} value={body} disabled={busy}
                  placeholder="예) 📣 #{강사명} 강사님의 #{강의명} 사전 설문입니다.&#10;#{설문폼주소}" onChange={event => setBody(event.target.value)} />
                {invalid && <p role="alert" className="text-sm text-destructive">{invalid}</p>}
              </div>
              <fieldset disabled={busy} className="grid gap-2">
                <legend className="mb-2 text-sm font-medium">변수 삽입</legend>
                <div className="flex flex-wrap gap-1.5">{Object.keys(phraseFields).map(name =>
                  <Button key={name} type="button" size="sm" variant="outline" onClick={() => insertVariable(name)}>{`#{${name}}`}</Button>)}</div>
                <p className="text-xs text-muted-foreground">본문에 {"#{이름}, #{링크}"}처럼 원하는 변수를 직접 입력할 수도 있습니다.</p>
              </fieldset>
            </>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setDialog(null)}>취소</Button>
            <Button type="submit" variant={dialog === "delete" ? "destructive" : "default"}
              disabled={busy || (dialog !== "delete" && (!title.trim() || !body.trim() || !!invalid))}>
              {busy ? "처리 중…" : dialog === "delete" ? "삭제하기" : "저장"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
