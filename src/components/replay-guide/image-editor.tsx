"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowUpRight, Circle, Grid3X3, Pencil, Square, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

import { bounds, containsPoint, corners, drawSelection, isMosaic, renderImage, type Mark, type Point, type Tool } from "./image-annotations";

type Stroke = { pointerId: number; index: number | null; origin: Point; mark: Mark };
const emptyMarks: Mark[] = [];

function applyStroke(marks: Mark[], { mark, index }: Stroke) {
  return index === null ? [...marks, mark] : marks.map((previous, i) => i === index ? mark : previous);
}

function pointOnCanvas(event: PointerEvent<HTMLCanvasElement>): Point {
  const canvas = event.currentTarget;
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) * canvas.width / rect.width)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) * canvas.height / rect.height)),
  };
}

type LoadImage = (signal: AbortSignal) => Promise<Blob>;

function ImageWorkspace({ existingSrc, loadExistingImage, onSave, saving, setSaving, onClose }: {
  existingSrc?: string;
  loadExistingImage?: LoadImage;
  onSave: (file: File) => Promise<void>; saving: boolean; setSaving: (saving: boolean) => void; onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<Tool>("rectangle");
  const [history, setHistory] = useState<Mark[][]>([]);
  const marks = history.at(-1) ?? emptyMarks;
  const [selected, setSelected] = useState<number | null>(null);
  const [drawing, setDrawing] = useState<Stroke | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  function startStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0 || drawing || saving || file) return;
    event.preventDefault();
    const origin = pointOnCanvas(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    const active = selected === null ? null : marks[selected];
    if (active && isMosaic(tool)) {
      const handles = corners(active);
      const radius = 10 * event.currentTarget.width / event.currentTarget.getBoundingClientRect().width;
      const handle = handles.findIndex(p => Math.hypot(p.x - origin.x, p.y - origin.y) <= radius);
      if (handle >= 0) {
        setDrawing({ pointerId: event.pointerId, index: selected, origin, mark: { tool: active.tool, start: handles[(handle + 2) % 4], end: handles[handle] } });
        return;
      }
    }
    setDrawing({ pointerId: event.pointerId, index: null, origin, mark: { tool, start: origin, end: origin } });
  }

  function finishStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (drawing?.pointerId !== event.pointerId) return;
    const end = pointOnCanvas(event);
    const mark = { ...drawing.mark, end };
    const { width, height } = bounds(mark);
    if (Math.hypot(end.x - drawing.origin.x, end.y - drawing.origin.y) < 2) {
      if (drawing.index === null && isMosaic(tool)) {
        const index = marks.map(item => containsPoint(item, end)).lastIndexOf(true);
        setSelected(index < 0 ? null : index);
      }
    } else if (!isMosaic(mark.tool) || Math.min(width, height) >= 2) {
      setHistory(previous => [...previous, applyStroke(marks, { ...drawing, mark })]);
      setSelected(isMosaic(mark.tool) ? drawing.index ?? marks.length : null);
    }
    setDrawing(null);
  }

  function choose(next?: File) {
    if (!next || saving) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(next.type) || next.size > 10 * 1024 * 1024) {
      toast("10MB 이하의 JPG, PNG, WebP 이미지를 선택해 주세요.", { tone: "error" });
      return;
    }
    setFile(next);
  }

  useEffect(() => {
    if (!file && !existingSrc) return;
    let current = true;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    const next = new Image();
    async function load() {
      const blob = file ?? (loadExistingImage ? await loadExistingImage(controller.signal) : null);
      if (!current) return;
      objectUrl = blob ? URL.createObjectURL(blob) : null;
      next.src = objectUrl ?? existingSrc!;
      await next.decode();
    }
    void load().then(() => {
      if (!current) return;
      setHistory([]);
      setSelected(null);
      setDrawing(null);
      setImage(next);
    }).catch(() => {
      if (current) {
        setLoadFailed(true);
        toast("이미지를 열 수 없습니다. 파일을 확인해 주세요.", { tone: "error" });
      }
    }).finally(() => { if (current) setFile(null); });
    return () => { current = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file, existingSrc, loadExistingImage]);

  const scale = image ? Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight)) : 1;
  const width = image ? Math.max(1, Math.round(image.naturalWidth * scale)) : 1;
  const height = image ? Math.max(1, Math.round(image.naturalHeight * scale)) : 1;
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !image) return;
    renderImage(ctx, image, drawing ? applyStroke(marks, drawing) : marks);
    const active = drawing?.mark ?? (selected === null ? null : marks[selected]);
    if (isMosaic(tool) && active && isMosaic(active.tool)) drawSelection(ctx, active);
  }, [image, marks, drawing, selected, tool]);

  async function save() {
    const canvas = canvasRef.current;
    if (!canvas || !image || file || saving || drawing) return;
    setSaving(true);
    try {
      const output = document.createElement("canvas");
      output.width = canvas.width;
      output.height = canvas.height;
      const ctx = output.getContext("2d");
      if (!ctx) throw new Error("편집한 이미지를 만들지 못했습니다.");
      renderImage(ctx, image, marks);
      const blob = await new Promise<Blob | null>(resolve => output.toBlob(resolve, "image/webp", 0.95));
      if (!blob) throw new Error("편집한 이미지를 만들지 못했습니다.");
      await onSave(new File([blob], "replay-guide-image." + (blob.type === "image/webp" ? "webp" : "png"), { type: blob.type }));
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : "이미지를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl" showCloseButton={!saving} onPaste={event => {
    if (existingSrc) return;
    const pasted = Array.from(event.clipboardData.items).find(item => item.kind === "file" && item.type.startsWith("image/"));
    if (pasted) { event.preventDefault(); choose(pasted.getAsFile() ?? undefined); }
  }}>
    <DialogHeader>
      <DialogTitle>{existingSrc ? "사진 편집" : "이미지 등록하기"}</DialogTitle>
      <DialogDescription>{existingSrc ? "도구를 선택하고 사진 위를 드래그하세요. 저장하면 원본 사진이 수정본으로 교체됩니다." : "이미지를 붙여넣거나 파일을 선택한 뒤, 표시할 곳을 드래그하세요."}</DialogDescription>
    </DialogHeader>
    {existingSrc ? !image && <p role="status">{loadFailed ? "사진을 열 수 없습니다. 창을 닫고 다시 열어 주세요." : "사진을 불러오는 중입니다."}</p> :
      <Input type="file" aria-label="이미지 파일 선택" accept="image/png,image/jpeg,image/webp" disabled={saving}
        onChange={event => { choose(event.target.files?.[0]); event.target.value = ""; }} />}
    {image && <>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="그리기 도구">
        <Button type="button" variant={tool === "rectangle" ? "default" : "outline"} aria-pressed={tool === "rectangle"} disabled={saving} onClick={() => setTool("rectangle")}><Square />사각형</Button>
        <Button type="button" variant={tool === "arrow" ? "default" : "outline"} aria-pressed={tool === "arrow"} disabled={saving} onClick={() => setTool("arrow")}><ArrowUpRight />화살표</Button>
        <Button type="button" variant={isMosaic(tool) ? "default" : "outline"} aria-pressed={isMosaic(tool)} disabled={saving} onClick={() => { if (!isMosaic(tool)) setTool("mosaic-rectangle"); }}><Grid3X3 />모자이크</Button>
        <Button type="button" variant="outline" disabled={saving || !!drawing || !history.length} onClick={() => { setHistory(previous => previous.slice(0, -1)); setSelected(null); }}><Undo2 />실행 취소</Button>
      </div>
      {isMosaic(tool) && <div className="space-y-2">
        <div className="flex gap-2" role="group" aria-label="모자이크 모양">
          <Button type="button" size="sm" variant={tool === "mosaic-rectangle" ? "default" : "outline"} aria-pressed={tool === "mosaic-rectangle"} disabled={saving} onClick={() => { setTool("mosaic-rectangle"); setSelected(null); }}><Square />네모</Button>
          <Button type="button" size="sm" variant={tool === "mosaic-circle" ? "default" : "outline"} aria-pressed={tool === "mosaic-circle"} disabled={saving} onClick={() => { setTool("mosaic-circle"); setSelected(null); }}><Circle />동그라미</Button>
        </div>
        <p className="text-sm text-muted-foreground">이미지 위를 드래그해 모자이크를 만드세요. 만든 영역을 누른 뒤 모서리를 드래그하면 크기를 조절할 수 있습니다.</p>
      </div>}
      <div className="flex min-w-0 justify-center overflow-hidden rounded-lg border bg-muted p-1">
        <canvas ref={canvasRef} width={width} height={height} aria-label="이미지에 표시 또는 모자이크 그리기"
          className="block h-auto max-h-[48dvh] w-auto max-w-full touch-none cursor-crosshair"
          onPointerDown={startStroke}
          onPointerMove={event => {
            if (drawing?.pointerId !== event.pointerId) return;
            setDrawing({ ...drawing, mark: { ...drawing.mark, end: pointOnCanvas(event) } });
          }}
          onPointerUp={finishStroke} onPointerCancel={() => setDrawing(null)} onLostPointerCapture={() => setDrawing(null)} />
      </div>
    </>}
    <DialogFooter>
      <Button type="button" variant="outline" disabled={saving} onClick={onClose}>취소</Button>
      <Button type="button" disabled={!image || !!file || !!drawing || saving || (!!existingSrc && !marks.length)} onClick={save}>{saving ? "저장 중…" : existingSrc ? "수정본 저장" : "이미지 저장"}</Button>
    </DialogFooter>
  </DialogContent>;
}

export function GuideImageEditor({ onSave, existingSrc, loadExistingImage }: { onSave: (file: File) => Promise<void>; existingSrc?: string; loadExistingImage?: LoadImage }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  return <Dialog open={open} onOpenChange={next => { if (!saving) setOpen(next); }}>
    <DialogTrigger asChild><Button type="button" size={existingSrc ? "sm" : "default"} variant="outline">{existingSrc && <Pencil />}{existingSrc ? "사진 편집" : "이미지 등록하기"}</Button></DialogTrigger>
    {open && <ImageWorkspace existingSrc={existingSrc} loadExistingImage={loadExistingImage} onSave={onSave} saving={saving} setSaving={setSaving} onClose={() => setOpen(false)} />}
  </Dialog>;
}
