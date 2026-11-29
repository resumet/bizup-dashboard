"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowUpRight, Square, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

type Tool = "rectangle" | "arrow";
type Point = { x: number; y: number };
type Mark = { tool: Tool; start: Point; end: Point };

function drawMark(ctx: CanvasRenderingContext2D, { tool, start, end }: Mark) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (tool === "rectangle") {
    ctx.strokeRect(start.x, start.y, dx, dy);
    return;
  }
  const angle = Math.atan2(dy, dx);
  const head = Math.min(ctx.lineWidth * 5, Math.hypot(dx, dy) * 0.55);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  for (const offset of [-Math.PI / 6, Math.PI / 6]) {
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - head * Math.cos(angle + offset), end.y - head * Math.sin(angle + offset));
  }
  ctx.stroke();
}

function pointOnCanvas(event: PointerEvent<HTMLCanvasElement>): Point {
  const canvas = event.currentTarget;
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) * canvas.width / rect.width)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) * canvas.height / rect.height)),
  };
}

function ImageWorkspace({ onSave, saving, setSaving, onClose }: {
  onSave: (file: File) => Promise<void>; saving: boolean; setSaving: (saving: boolean) => void; onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ pointerId: number; start: Point; tool: Tool } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<Tool>("rectangle");
  const [marks, setMarks] = useState<Mark[]>([]);
  const [drawing, setDrawing] = useState<Mark | null>(null);

  function endStroke() {
    stroke.current = null;
    setDrawing(null);
  }

  function finishStroke(event: PointerEvent<HTMLCanvasElement>) {
    const current = stroke.current;
    if (current?.pointerId !== event.pointerId) return;
    const end = pointOnCanvas(event);
    if (Math.hypot(end.x - current.start.x, end.y - current.start.y) >= 2) {
      setMarks(previous => [...previous, { tool: current.tool, start: current.start, end }]);
    }
    endStroke();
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
    if (!file) return;
    let current = true;
    const url = URL.createObjectURL(file);
    const next = new Image();
    next.src = url;
    void next.decode().then(() => {
      if (!current) return;
      setMarks([]);
      endStroke();
      setImage(next);
    }).catch(() => {
      if (current) toast("이미지를 열 수 없습니다. 파일을 확인해 주세요.", { tone: "error" });
    }).finally(() => { if (current) setFile(null); });
    return () => { current = false; URL.revokeObjectURL(url); };
  }, [file]);

  const scale = image ? Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight)) : 1;
  const width = image ? Math.max(1, Math.round(image.naturalWidth * scale)) : 1;
  const height = image ? Math.max(1, Math.round(image.naturalHeight * scale)) : 1;
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !image) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = Math.max(2, Math.max(width, height) / 280);
    ctx.lineJoin = ctx.lineCap = "round";
    for (const mark of marks) drawMark(ctx, mark);
    if (drawing) drawMark(ctx, drawing);
  }, [image, width, height, marks, drawing]);

  async function save() {
    const canvas = canvasRef.current;
    if (!canvas || !image || file || saving || drawing) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.95));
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
    const pasted = Array.from(event.clipboardData.items).find(item => item.kind === "file" && item.type.startsWith("image/"));
    if (pasted) { event.preventDefault(); choose(pasted.getAsFile() ?? undefined); }
  }}>
    <DialogHeader>
      <DialogTitle>이미지 추가</DialogTitle>
      <DialogDescription>이미지를 붙여넣거나 파일을 선택한 뒤, 표시할 곳을 드래그하세요.</DialogDescription>
    </DialogHeader>
    <Input type="file" aria-label="이미지 파일 선택" accept="image/png,image/jpeg,image/webp" disabled={saving}
      onChange={event => { choose(event.target.files?.[0]); event.target.value = ""; }} />
    {image && <>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="그리기 도구">
        <Button type="button" variant={tool === "rectangle" ? "default" : "outline"} aria-pressed={tool === "rectangle"} disabled={saving} onClick={() => setTool("rectangle")}><Square />사각형</Button>
        <Button type="button" variant={tool === "arrow" ? "default" : "outline"} aria-pressed={tool === "arrow"} disabled={saving} onClick={() => setTool("arrow")}><ArrowUpRight />화살표</Button>
        <Button type="button" variant="outline" disabled={saving || !marks.length} onClick={() => setMarks(previous => previous.slice(0, -1))}><Undo2 />실행 취소</Button>
      </div>
      <div className="flex min-w-0 justify-center overflow-hidden rounded-lg border bg-muted p-1">
        <canvas ref={canvasRef} width={width} height={height} aria-label="이미지에 빨간 표시 그리기"
          className="block h-auto max-h-[48dvh] w-auto max-w-full touch-none cursor-crosshair"
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0 || saving || file) return;
            event.preventDefault();
            const start = pointOnCanvas(event);
            event.currentTarget.setPointerCapture(event.pointerId);
            stroke.current = { pointerId: event.pointerId, tool, start };
            setDrawing({ tool, start, end: start });
          }}
          onPointerMove={event => {
            const current = stroke.current;
            if (current?.pointerId !== event.pointerId) return;
            setDrawing({ tool: current.tool, start: current.start, end: pointOnCanvas(event) });
          }}
          onPointerUp={finishStroke} onPointerCancel={endStroke}
          onPointerLeave={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) finishStroke(event); }} />
      </div>
    </>}
    <DialogFooter>
      <Button type="button" variant="outline" disabled={saving} onClick={onClose}>취소</Button>
      <Button type="button" disabled={!image || !!file || !!drawing || saving} onClick={save}>{saving ? "저장 중…" : "이미지 저장"}</Button>
    </DialogFooter>
  </DialogContent>;
}

export function GuideImageEditor({ onSave }: { onSave: (file: File) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  return <Dialog open={open} onOpenChange={next => { if (!saving) setOpen(next); }}>
    <DialogTrigger asChild><Button type="button" variant="outline">이미지 추가</Button></DialogTrigger>
    {open && <ImageWorkspace onSave={onSave} saving={saving} setSaving={setSaving} onClose={() => setOpen(false)} />}
  </Dialog>;
}
