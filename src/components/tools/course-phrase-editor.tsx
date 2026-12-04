"use client";

import { useRef, useState } from "react";
import { Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { generateCoursePhrase, phraseFields, variableError, type PhraseCourse, type PhraseTemplate } from "@/lib/course-phrases/model";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";

const selectClass = "h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm";

export function CoursePhraseEditor({ initialTemplates, courses }: { initialTemplates: PhraseTemplate[]; courses: PhraseCourse[] }) {
  const [templates, setTemplates] = useState(initialTemplates);
  const [templateId, setTemplateId] = useState(initialTemplates[0]?.id ?? "");
  const [courseId, setCourseId] = useState("");
  const [dialog, setDialog] = useState<"add" | "edit" | "delete" | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; error: string } | null>(null);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const selected = templates.find(item => item.id === templateId);
  const course = courses.find(item => item.id === courseId);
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
      const next = templates.filter(item => item.id !== saved.id);
      if (dialog !== "delete") next.push(saved);
      next.sort((a, b) => a.title.localeCompare(b.title, "ko") || a.id.localeCompare(b.id));
      setTemplates(next);
      setTemplateId(dialog === "delete" ? next[0]?.id ?? "" : saved.id);
      setResult(null);
      toast(dialog === "delete" ? "문구를 삭제했습니다." : "문구를 저장했습니다.");
      setDialog(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "다시 시도해 주세요.", { tone: "error" });
    } finally { setBusy(false); }
  }

  async function copy() {
    if (!result?.text) return;
    try {
      await navigator.clipboard.writeText(result.text);
      toast("생성한 문구를 복사했습니다.");
    } catch { toast("클립보드에 접근할 수 없습니다. 결과에서 문구를 선택해 복사해 주세요.", { tone: "error" }); }
  }

  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <Card className="min-w-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>저장된 문구</CardTitle>
        <Button size="sm" onClick={() => open("add")}><Plus />문구 추가</Button>
      </CardHeader>
      <CardContent className="grid gap-4">
        {selected ? <>
          <select aria-label="저장된 문구 선택" className={selectClass} value={templateId} onChange={event => { setTemplateId(event.target.value); setResult(null); }}>
            {templates.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
          <p className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted p-4 text-sm leading-6">{selected.body}</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => open("edit")}>수정</Button>
            <Button size="sm" variant="outline" className="text-destructive" onClick={() => open("delete")}>삭제</Button>
          </div>
        </> : <p className="text-sm text-muted-foreground">문구 추가를 눌러 첫 공통문구를 등록하세요.</p>}
      </CardContent>
    </Card>
    <Card className="min-w-0">
      <CardHeader><CardTitle>강의별 문구 생성</CardTitle></CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="phrase-course">강의 선택</Label>
          <select id="phrase-course" value={courseId} className={selectClass} onChange={event => { setCourseId(event.target.value); setResult(null); }}>
            <option value="">{courses.length ? "강의를 선택하세요" : "선택할 강의가 없습니다"}</option>
            {courses.map(item => <option key={item.id} value={item.id}>
              {[item.name, item.instructor_name, item.cohort && formatDashboardCohort(item.cohort)].filter(Boolean).join(" · ")}
            </option>)}
          </select>
        </div>
        <Button className="justify-self-start" disabled={!selected || !course}
          onClick={() => { if (selected && course) setResult(generateCoursePhrase(selected.body, course)); }}>생성하기</Button>
        {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
        {result?.text && <div className="grid gap-2 border-t pt-4">
          <div className="flex items-center justify-between"><Label htmlFor="phrase-result">생성된 문구</Label>
            <Button size="sm" variant="outline" onClick={copy}><Copy />복사</Button></div>
          <Textarea id="phrase-result" className="min-h-40" readOnly value={result.text} />
        </div>}
      </CardContent>
    </Card>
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
                <p className="text-xs text-muted-foreground">설문폼주소는 강의 상세의 사전질문지 폼주소를 사용합니다.</p>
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
  </div>;
}
