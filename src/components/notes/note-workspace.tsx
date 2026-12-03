"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowLeft, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CourseExtraMenu } from "@/components/course-operations/course-extra-menu";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { MAX_NOTE_BYTES, noteCourseLabel, noteDate, type NoteBlock, type NoteCourse, type NoteDetail } from "@/lib/notes/model";

const listPath = "/services/tools/notes";
const emptyBlock: NoteBlock = { id: "00000000-0000-4000-8000-000000000001", type: "text", text: "" };
const newText = (text = ""): NoteBlock => ({ id: crypto.randomUUID(), type: "text", text });

async function photoBlock(file: File): Promise<NoteBlock> {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error();
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL("image/webp", 0.82);
    if (!src.startsWith("data:image/webp;")) throw new Error();
    return { id: crypto.randomUUID(), type: "image", src, alt: file.name.slice(0, 255) || "첨부 사진" };
  } finally { image.close(); }
}

export function NoteWorkspace({ note, canEdit, courses }: { note: NoteDetail | null; canEdit: boolean; courses: NoteCourse[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!note);
  const [blocks, setBlocks] = useState<NoteBlock[]>(note?.blocks ?? [emptyBlock]);
  const [courseId, setCourseId] = useState(note?.course?.id ?? "");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cursor = useRef<{ id: string; at: number } | null>(null);

  async function insertPhoto(file: File) {
    setBusy(true);
    const position = cursor.current;
    try {
      const image = await photoBlock(file);
      const index = blocks.findIndex((b) => b.id === position?.id);
      const current = blocks[index];
      const tail = newText(current?.type === "text" && position ? current.text.slice(position.at) : "");
      const next = [...blocks];
      if (current?.type === "text" && position) next.splice(index, 1, { ...current, text: current.text.slice(0, position.at) }, image, tail);
      else next.push(image, tail);
      setBlocks(next);
      cursor.current = { id: tail.id, at: 0 };
      requestAnimationFrame(() => document.getElementById(tail.id)?.focus());
    } catch { toast("사진을 읽지 못했습니다. JPG, PNG 또는 WebP 사진을 선택해 주세요.", { tone: "error" }); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  async function submit(deleting = false) {
    if (deleting && !window.confirm("이 메모와 첨부된 사진을 삭제할까요?")) return;
    if (!deleting && !blocks.some((b) => b.type === "image" || b.text.trim())) {
      toast("내용이나 사진을 추가해 주세요.", { tone: "info" }); return;
    }
    setBusy(true);
    try {
      const body = JSON.stringify({ blocks: deleting ? undefined : blocks, courseId: deleting ? undefined : courseId || null, updatedAt: note?.updated_at });
      if (new Blob([body]).size > MAX_NOTE_BYTES) throw new Error("사진을 줄여 메모를 4MB 이내로 저장해 주세요.");
      const response = await fetch(note ? `/api/notes/${note.id}` : "/api/notes", {
        method: deleting ? "DELETE" : note ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      toast(deleting ? "메모를 삭제했습니다." : "메모를 저장했습니다.");
      if (deleting) router.replace(listPath);
      else if (!note) router.replace(`${listPath}/${result.id}`);
      else setEditing(false);
      router.refresh();
    } catch (error) { toast(error instanceof Error ? error.message : "메모를 저장하지 못했습니다.", { tone: "error" }); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-3xl space-y-5 p-5 sm:p-8">
    <Button variant="ghost" size="sm" asChild><Link href={listPath}><ArrowLeft />메모 목록</Link></Button>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{editing ? note ? "메모 수정" : "메모 작성" : "메모"}</h1>
      <div className="flex flex-wrap gap-2">
        {note?.course && <CourseExtraMenu courseId={note.course.id} compact />}
        {editing ? <>
          <Button disabled={busy} variant="outline" onClick={() => input.current?.click()}><ImagePlus />사진 삽입</Button>
          <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) void insertPhoto(file); }} />
          {note && <Button disabled={busy} variant="outline" onClick={() => setEditing(false)}>취소</Button>}
          <Button disabled={busy} onClick={() => void submit()}>저장</Button>
        </> : canEdit && <>
          <Button onClick={() => { setBlocks(note?.blocks ?? [emptyBlock]); setCourseId(note?.course?.id ?? ""); setEditing(true); }} disabled={busy}>수정</Button>
          <Button variant="outline" onClick={() => void submit(true)} disabled={busy}><Trash2 />삭제</Button>
        </>}
      </div>
    </div>
    {note && <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
      {Object.entries({ 작성자: note.author_name, 작성일: noteDate(note.created_at), "최종 수정일": noteDate(note.updated_at) }).map(([label, value]) =>
        <div key={label} className="flex gap-1.5"><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    {editing ? <div className="space-y-1.5">
      <label htmlFor="note-course" className="text-sm font-medium">관련 강의</label>
      <select id="note-course" value={courseId} onChange={(e) => setCourseId(e.target.value)} disabled={busy}
        className="block h-10 w-full rounded-md border bg-background px-3 text-sm">
        <option value="">연결 안 함</option>
        {note?.course && !courses.some((course) => course.id === note.course?.id) && (
          <option disabled value={note.course.id}>{noteCourseLabel(note.course)} (기존 연결)</option>
        )}
        {courses.map((course) => <option key={course.id} value={course.id}>{noteCourseLabel(course)}</option>)}
      </select>
      <p className="text-xs text-muted-foreground">강의 등록 전에는 메모만 저장하고 나중에 연결할 수 있습니다.</p>
    </div> : <p className="text-sm"><span className="mr-2 text-muted-foreground">관련 강의</span>{note?.course ? noteCourseLabel(note.course) : "연결 안 함"}</p>}
    <div className="space-y-3 rounded-xl border bg-background p-4 sm:p-6">
      {(editing ? blocks : note?.blocks ?? []).map((b) => b.type === "image" ? <figure key={b.id} className="space-y-1">
        <Image src={b.src} alt={b.alt || "첨부 사진"} width={1200} height={800} unoptimized className="h-auto max-h-[75vh] w-auto max-w-full rounded-lg object-contain" />
        {editing && <Button variant="ghost" size="sm" disabled={busy} onClick={() => setBlocks(blocks.filter((item) => item.id !== b.id))}><Trash2 />사진 제거</Button>}
      </figure> : editing ? <Textarea key={b.id} id={b.id} aria-label="메모 내용" value={b.text} readOnly={busy} placeholder="내용을 입력하세요."
        onSelect={(e) => { cursor.current = { id: b.id, at: e.currentTarget.selectionStart }; }}
        onFocus={(e) => { cursor.current = { id: b.id, at: e.currentTarget.selectionStart }; }}
        onChange={(e) => { const text = e.target.value; setBlocks(blocks.map((item) => item.id === b.id ? { ...b, text } : item)); }}
        onPaste={(e) => { const file = e.clipboardData.files[0]; if (!busy && file?.type.startsWith("image/")) { e.preventDefault(); cursor.current = { id: b.id, at: e.currentTarget.selectionStart }; void insertPhoto(file); } }}
      /> : b.text && <p key={b.id} className="whitespace-pre-wrap break-words">{b.text}</p>)}
    </div>
  </main>;
}
