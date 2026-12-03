"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { STREAM_UPLOAD_LIMIT } from "@/lib/webinar-information/stream-image";

export function StreamImageCard({ courseId, initialVersion, loadFailed }: {
  courseId: string; initialVersion?: string; loadFailed: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [savedVersion, setSavedVersion] = useState("");
  const [busy, setBusy] = useState(false);
  const version = savedVersion || initialVersion;
  const endpoint = `/api/course-operations/${courseId}/webinar-information/stream-image`;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  function selectFile(candidate?: File | null) {
    if (!candidate) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(candidate.type) || !candidate.size || candidate.size > STREAM_UPLOAD_LIMIT) {
      toast("4MB 이하의 PNG, JPG, WebP 이미지를 선택해 주세요.", { tone: "error" });
      return;
    }
    setFile(candidate);
    setPreview(URL.createObjectURL(candidate));
  }
  function close() {
    setOpen(false);
    setFile(null);
    setPreview("");
  }
  async function save() {
    if (!file || busy) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch(endpoint, { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "스트림 이미지를 저장하지 못했습니다.");
      setSavedVersion(result.version);
      toast("스트림 정보를 저장했습니다.");
      close();
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "저장하지 못했습니다.", { tone: "error" });
    } finally { setBusy(false); }
  }
  return <Card className="mx-auto mt-6 max-w-5xl">
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b">
      <CardTitle>스트림 정보</CardTitle>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}><ImagePlus />스트림 정보 저장하기</Button>
    </CardHeader>
    <CardContent>
      {version ? <Image unoptimized src={`${endpoint}?v=${encodeURIComponent(version)}`} width={1000} height={1000}
        className="h-auto max-h-[80vh] w-auto max-w-full rounded-lg object-contain" alt="저장된 유튜브 스트림 정보" />
        : loadFailed ? <p role="alert" className="text-sm">저장된 이미지를 확인하지 못했습니다. <button className="underline" onClick={() => router.refresh()}>다시 조회</button></p>
        : <p className="text-sm text-muted-foreground">저장된 스트림 이미지가 없습니다.</p>}
    </CardContent>
    <Dialog open={open} onOpenChange={value => { if (!value && !busy) close(); }}>
      <DialogContent onPaste={event => {
        if (busy) return;
        const image = Array.from(event.clipboardData.items).find(item => item.type.startsWith("image/"));
        if (image) { event.preventDefault(); selectFile(image.getAsFile()); }
      }}>
        <DialogHeader><DialogTitle>스트림 정보 저장하기</DialogTitle>
          <DialogDescription>종료 화면 캡처를 붙여넣거나 선택해 주세요. PNG, JPG, WebP 한 장을 4MB까지 저장할 수 있습니다.{version && " 저장하면 기존 이미지가 교체됩니다."}</DialogDescription>
        </DialogHeader>
        <input type="file" hidden accept="image/png,image/jpeg,image/webp" ref={input}
          onChange={event => { selectFile(event.target.files?.[0]); event.target.value = ""; }} />
        <button type="button" disabled={busy} onClick={() => input.current?.click()}
          className="flex min-h-28 items-center justify-center rounded-lg border border-dashed p-3 text-sm hover:bg-muted/40" aria-label="스트림 이미지 선택">
          {preview ? <Image unoptimized src={preview} width={800} height={800} alt="저장할 스트림 이미지 미리보기" className="h-auto max-h-[42vh] w-auto max-w-full object-contain" />
            : "이미지 선택 또는 붙여넣기"}
        </button>
        <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={close}>취소</Button>
          <Button type="button" disabled={busy || !file} onClick={save}>{busy ? "저장 중…" : "저장"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </Card>;
}
