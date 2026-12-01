"use client";

import { CourseDetailButton } from "@/components/course-operations/course-detail-button";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { issueCourseShortLink } from "@/lib/short-links/browser";
import { MAX_FAQ_QUESTIONS, type ReplayGuide, type GuideState, type ReplayQuestion } from "@/lib/replay-guide/model";
import { GuideView } from "./guide";
import { GuideImageEditor } from "./image-editor";
import { GuideTemplateDialog } from "./template-dialog";

type Section = ReplayGuide["sections"][number];
function ItemImages({ item, onRemove, onUpload }: {
  item: ReplayQuestion; onRemove: (url: string) => void; onUpload: (file: File) => Promise<void>;
}) {
  return <>
    {item.images.map((src, i) => <div key={src} className="flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="h-16 w-24 rounded border object-contain" src={src} alt={`${item.heading} 화면 ${i + 1}`} />
      <Button variant="ghost" onClick={() => onRemove(src)}>이미지 제거</Button>
    </div>)}
    {item.images.length < 8 && <GuideImageEditor onSave={onUpload} />}
  </>;
}
export function GuideEditor(initial: { courseId: string; draft: ReplayGuide; state: GuideState }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial.draft);
  const [state, setState] = useState(initial.state);
  const [savedDraft, setSavedDraft] = useState(initial.draft);
  const [pending, setPending] = useState<"manual" | "auto" | null>(null);
  const [conflict, setConflict] = useState(false);
  const requestInFlight = useRef(false);
  const invalidDraft = useRef<ReplayGuide | null>(null);
  const [removedSections, setRemovedSections] = useState<{ section: Section; index: number }[]>([]);
  const headerRef = useRef<HTMLElement>(null);
  const busy = pending !== null;
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const api = `/api/course-operations/${initial.courseId}/replay-guide`;
  const href = state.shortUrl || state.path;

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const measure = () => header.parentElement?.style.setProperty("--guide-header-height", `${header.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const pane = previewRef.current;
    const active = pane?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!pane || !active || pane.scrollHeight <= pane.clientHeight) return;
    const viewport = pane.getBoundingClientRect();
    const section = active.getBoundingClientRect();
    if (section.top < viewport.top + 8 || section.bottom > viewport.bottom - 8) {
      pane.scrollTop += section.top - viewport.top - 8;
    }
  }, [activeSectionId]);

  function focusHeading(id: string) {
    setActiveSectionId(id);
    requestAnimationFrame(() => document.getElementById(`replay-heading-${id}`)?.focus());
  }

  function editorCard(id: string | null) {
    return `rounded-lg border p-4 ${activeSectionId === id
      ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500 dark:bg-blue-950"
      : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"}`;
  }

  function change(id: string, patch: Partial<Section> | ((section: Section) => Partial<Section>)) {
    setDraft(prev => ({ ...prev, sections: prev.sections.map(s => s.id === id ? { ...s, ...(typeof patch === "function" ? patch(s) : patch) } : s) }));
  }
  function changeQuestion(sectionId: string, questionId: string, patch: Partial<ReplayQuestion>) {
    change(sectionId, section => ({ questions: section.questions?.map(q => q.id === questionId ? { ...q, ...patch } : q) }));
  }
  async function run(work: () => Promise<void>, mode: "manual" | "auto" = "manual") {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setPending(mode);
    try { await work(); }
    catch (error) { toast(error instanceof Error ? error.message : "요청을 처리하지 못했습니다.", { tone: "error" }); }
    finally { requestInFlight.current = false; setPending(null); }
  }
  async function save(action: "save" | "publish" | "access", mode: "manual" | "auto" = "manual") {
    await run(async () => {
      const body = action === "access" ? { enabled: !state.enabled } : { draft };
      const response = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, revision: state.revision, ...body }) });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) setConflict(true);
        if (response.status === 400 && action === "save") invalidDraft.current = draft;
        throw new Error(result.message || "안내문을 저장하지 못했습니다.");
      }
      setState(result);
      setConflict(false);
      if (action !== "access") setSavedDraft(draft);
      toast(action === "save" ? (mode === "auto" ? "초안을 자동저장했습니다." : "초안을 저장했습니다.") : result.enabled ? "안내문을 공개했습니다." : "공개를 중지했습니다.");
      if (mode === "manual") router.refresh();
    }, mode);
  }
  const autoSave = useEffectEvent(() => {
    if (draft !== savedDraft && draft !== invalidDraft.current && !conflict) void save("save", "auto");
  });
  useEffect(() => {
    const timer = window.setInterval(() => autoSave(), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  function removeSection(section: Section, index: number) {
    if (draft.sections.length <= 1) return;
    const sections = draft.sections.filter(s => s.id !== section.id);
    setRemovedSections(history => [...history, { section, index }]);
    setDraft({ ...draft, sections });
    focusHeading(sections[Math.min(index, sections.length - 1)].id);
  }
  function undoRemoval() {
    const last = removedSections.at(-1);
    if (!last || draft.sections.length >= 20) return;
    const sections = [...draft.sections];
    sections.splice(last.index, 0, last.section);
    setDraft({ ...draft, sections });
    setRemovedSections(history => history.slice(0, -1));
    focusHeading(last.section.id);
  }
  async function upload(id: string, file: File, questionId?: string) {
    const form = new FormData();
    form.set("file", file);
    const response = await fetch(`${api}/images`, { method: "POST", body: form });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.url) throw new Error(result?.message || "이미지를 업로드하지 못했습니다. 파일 크기를 확인해 주세요.");
    change(id, section => questionId ? {
      questions: section.questions?.map(q => q.id === questionId ? { ...q, images: [...q.images, result.url] } : q),
    } : { images: [...section.images, result.url] });
    toast("이미지를 추가했습니다. 안내문을 저장해 주세요.");
  }
  function sectionFields(section: Section) {
    return <div className="space-y-3">
      <label className="grid gap-1 text-sm">안내 내용<Textarea value={section.body} rows={4} maxLength={8000} onChange={e => change(section.id, { body: e.target.value })} /></label>
      <label className="grid gap-1 text-sm">참고·주의사항<Textarea value={section.note} maxLength={3000} onChange={e => change(section.id, { note: e.target.value })} /></label>
      <label className="grid gap-1 text-sm">안내 링크<Input type="url" value={section.link} maxLength={2048} onChange={e => change(section.id, { link: e.target.value })} /></label>
      <ItemImages item={section} onRemove={src => change(section.id, { images: section.images.filter(url => url !== src) })} onUpload={file => upload(section.id, file)} />
    </div>;
  }
  return <main className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-8">
    <header ref={headerRef} className="sticky top-[calc(var(--spacing)*29+1px)] z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background px-4 py-3 shadow-sm lg:top-16">
      <h1 className="text-2xl font-bold">다시보기 안내문 편집</h1>
      <div className="flex flex-wrap items-center gap-2">
        <CourseDetailButton courseId={initial.courseId} />
        <span role="status" className="text-xs text-muted-foreground">{conflict ? "자동저장 중지 · 새로고침 필요" : pending === "auto" ? "자동저장 중…" : draft !== savedDraft ? "미저장 변경사항" : "30초 자동저장"}</span>
        <GuideTemplateDialog api={api} draft={draft} busy={busy} onApply={(templateId, close) => run(async () => {
          const response = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "applyTemplate", revision: state.revision, templateId }) });
          const result = await response.json();
          if (!response.ok) {
            if (response.status === 409) setConflict(true);
            throw new Error(result.message || "안내문 템플릿을 적용하지 못했습니다.");
          }
          setState(result.state);
          setDraft(result.draft);
          setSavedDraft(result.draft);
          setRemovedSections([]);
          setActiveSectionId(null);
          setConflict(false);
          toast("템플릿을 초안에 적용했습니다.");
          close();
          router.refresh();
        })} />
        <Button variant="outline" disabled={pending === "manual" || !removedSections.length || draft.sections.length >= 20} onClick={undoRemoval}>섹션 되돌리기</Button>
        <Button variant="outline" disabled={busy} onClick={() => save("save")}>초안 저장</Button>
        <Button disabled={busy} onClick={() => save("publish")}>{state.path ? "편집 내용 공개" : "외부 공개"}</Button>
      </div>
    </header>
    {state.path && <section className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
      <strong>{state.enabled ? "공개 중" : "공개 중지"}</strong>
      <span className="min-w-0 break-all text-sm">{href}</span>
      {state.enabled && <Button asChild variant="outline"><a href={href} target="_blank" rel="noopener noreferrer">새 창에서 열기</a></Button>}
      <Button variant="outline" disabled={busy} onClick={() => run(async () => {
        await navigator.clipboard.writeText(new URL(href, window.location.origin).href); toast("링크를 복사했습니다.");
      })}>주소 복사</Button>
      <Button variant="outline" disabled={busy} onClick={() => save("access")}>{state.enabled ? "공개 중지" : "다시 활성화"}</Button>
      {!state.shortUrl && <Button variant="outline" disabled={busy || !state.enabled} onClick={() => run(async () => {
        const link = await issueCourseShortLink({ course_id: initial.courseId, purpose: "replay-guide" });
        setState(prev => ({ ...prev, shortUrl: link.short_url })); toast("단축링크를 저장했습니다.");
        router.refresh();
      })}>단축링크 발급</Button>}
    </section>}
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <fieldset disabled={pending === "manual"} className="min-w-0 space-y-4 [&_input]:scroll-mt-[calc(var(--guide-header-height)+8rem)] [&_textarea]:scroll-mt-[calc(var(--guide-header-height)+8rem)]">
        <label className={`grid gap-2 text-sm font-medium ${editorCard(null)}`} onFocus={() => setActiveSectionId(null)} onPointerDown={() => setActiveSectionId(null)}>
          안내문 제목<Input value={draft.title} maxLength={200} onChange={e => setDraft({ ...draft, title: e.target.value })} />
        </label>
        {draft.sections.map((section, i) => <div key={section.id} className={`space-y-3 ${editorCard(section.id)}`}
          onFocus={() => setActiveSectionId(section.id)} onPointerDown={() => setActiveSectionId(section.id)}>
          <label className="grid gap-1 text-sm font-medium">{i + 1}. 섹션 제목<Input id={`replay-heading-${section.id}`} value={section.heading} maxLength={200} onChange={e => change(section.id, { heading: e.target.value })} /></label>
          {section.questions ? <details className="space-y-2">
            <summary className="cursor-pointer text-sm font-medium">FAQ 공통 안내</summary>
            {sectionFields(section)}
          </details> : sectionFields(section)}
          {section.questions && <>
            {section.questions.map((q, index) => <fieldset key={q.id} className="min-w-0 space-y-3 rounded-lg border bg-card p-3">
              <legend className="px-1 text-sm font-semibold">질문 {index + 1}</legend>
              <label className="grid gap-1 text-sm">소제목<Input value={q.heading} maxLength={200} onChange={e => changeQuestion(section.id, q.id, { heading: e.target.value })} /></label>
              <label className="grid gap-1 text-sm">답변<Textarea value={q.body} rows={3} maxLength={8000} onChange={e => changeQuestion(section.id, q.id, { body: e.target.value })} /></label>
              <ItemImages item={q} onRemove={src => changeQuestion(section.id, q.id, { images: q.images.filter(url => url !== src) })} onUpload={file => upload(section.id, file, q.id)} />
              <label className="grid gap-1 text-sm">관련 링크<Input type="url" value={q.link} maxLength={2048} onChange={e => changeQuestion(section.id, q.id, { link: e.target.value })} /></label>
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="outline">질문 제거</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>질문을 제거할까요?</AlertDialogTitle>
                    <AlertDialogDescription>‘{q.heading.trim() || `질문 ${index + 1}`}’의 답변과 첨부 이미지를 초안에서 제거합니다.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>취소</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={() => change(section.id, s => ({ questions: s.questions?.filter(item => item.id !== q.id) }))}>제거</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </fieldset>)}
            <Button variant="outline" disabled={section.questions.length >= MAX_FAQ_QUESTIONS} onClick={() => {
              const question = { id: crypto.randomUUID(), heading: "", body: "", images: [], link: "" };
              change(section.id, s => ({ questions: [...(s.questions ?? []), question] }));
            }}>질문 추가</Button>
          </>}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" disabled={draft.sections.length === 1}>섹션 제거</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>섹션을 제거할까요?</AlertDialogTitle>
                <AlertDialogDescription>‘{section.heading.trim() || `${i + 1}번 섹션`}’의 내용과 이미지를 초안에서 제거합니다.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>취소</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => removeSection(section, i)}>제거</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>)}
        <Button variant="outline" disabled={draft.sections.length >= 20} onClick={() => {
          const id = crypto.randomUUID();
          setDraft({ ...draft, sections: [...draft.sections, { id, heading: "", body: "", note: "", link: "", images: [] }] });
          focusHeading(id);
        }}>섹션 추가</Button>
        {!draft.sections.some(s => s.questions) && <Button variant="outline" disabled={draft.sections.length >= 20} onClick={() => {
          const id = crypto.randomUUID();
          setDraft({ ...draft, sections: [...draft.sections, { id, heading: "자주 묻는 질문", body: "", note: "", link: "", images: [], questions: [] }] });
          focusHeading(id);
        }}>자주 묻는 질문 추가</Button>}
      </fieldset>
      <section className="min-w-0 space-y-3 lg:sticky lg:top-[calc(5rem+var(--guide-header-height))]">
        <h2 className="font-semibold">미리보기</h2>
        <div ref={previewRef} className="lg:max-h-[calc(100dvh-8.5rem-var(--guide-header-height))] lg:overflow-auto">
          <GuideView draft={draft} activeSectionId={activeSectionId} />
        </div>
      </section>
    </div>
  </main>;
}
