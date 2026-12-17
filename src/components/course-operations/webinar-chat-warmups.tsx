"use client";

import Image from "next/image";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { defaultWarmupBody, imageSlots, validateWarmupImage, warmupDate, warmupDays, warmupLabel, type Warmup } from "@/lib/webinar-messages/warmups";
import { prepareWarmupUploads } from "@/lib/webinar-messages/warmup-image-upload";

type PendingImage = { file: File; url: string };
type Edit = { body?: string; images?: Partial<Record<number, PendingImage | null>> };

export function WebinarChatWarmups({ courseId, startsAt, initial, active, initialDay }: { courseId: string; startsAt: string | null; initial: Warmup[]; active: boolean; initialDay: number }) {
  const [day, setDay] = useState<number>(initialDay);
  const [saved, setSaved] = useState(initial);
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [saving, setSaving] = useState(false);
  const entry = saved.find(row => row.days_before === day);
  const edit = edits[day] ?? {};
  const baseBody = entry?.body ?? defaultWarmupBody(startsAt, day);
  const body = edit.body ?? baseBody;
  const endpoint = `/api/course-operations/${courseId}/webinar-messages/warmups/${day}`;
  const previewUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, []);
  const images = imageSlots.map(slot => {
    const pending = edit.images?.[slot.number];
    const url = pending?.url ?? (pending !== null && entry?.[slot.flag] ? `${endpoint}?image=${slot.number}&v=${entry.revision}` : "");
    return { ...slot, pending, url };
  });
  const visible = images.filter(image => image.url);

  function releasePreview(image?: PendingImage | null) {
    if (image && previewUrls.current.delete(image.url)) URL.revokeObjectURL(image.url);
  }
  function update(patch: Edit) {
    setEdits(current => {
      const next = { ...current };
      const value = { ...current[day], ...patch };
      if (value.body === baseBody) delete value.body;
      if (!Object.keys(value.images ?? {}).length) delete value.images;
      if (value.body === undefined && !value.images) delete next[day];
      else next[day] = value;
      return next;
    });
  }
  function addFiles(files: File[]) {
    const available = images.filter(image => !image.url);
    if (files.length > available.length) {
      toast("이미지는 날짜별로 최대 3장까지 등록할 수 있습니다.", { tone: "info" });
      return;
    }
    try {
      files.forEach(validateWarmupImage);
      const changes = { ...edit.images };
      files.forEach((file, index) => {
        const url = URL.createObjectURL(file);
        previewUrls.current.add(url);
        changes[available[index].number] = { file, url };
      });
      update({ images: changes });
    } catch (error) { toast(error instanceof Error ? error.message : "이미지를 확인해 주세요.", { tone: "error" }); }
  }
  const pasteImages = useEffectEvent((event: ClipboardEvent) => {
    if (!active || saving || !event.clipboardData) return;
    const clipboard = event.clipboardData;
    let files = Array.from(clipboard.files);
    if (!files.length) files = Array.from(clipboard.items).flatMap(item => item.getAsFile() ?? []);
    const pasted = files.filter(file => file.type.startsWith("image/"));
    if (pasted.length) { event.preventDefault(); addFiles(pasted); }
  });
  useEffect(() => {
    if (!active) return;
    const onPaste = (event: ClipboardEvent) => pasteImages(event);
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [active]);

  function removeImage(image: (typeof images)[number]) {
    releasePreview(image.pending);
    const changes = { ...edit.images };
    if (entry?.[image.flag]) changes[image.number] = null;
    else delete changes[image.number];
    update({ images: changes });
  }
  async function save() {
    setSaving(true);
    try {
      const data = new FormData();
      data.set("body", body);
      data.set("revision", String(entry?.revision ?? 0));
      const replacements = images.filter(image => image.pending);
      const uploads = await prepareWarmupUploads(replacements.map(image => image.pending!.file));
      for (const image of images) if (image.pending === null) data.set(image.action, "remove");
      replacements.forEach((image, index) => {
        data.set(image.action, "replace");
        data.set(image.field, uploads[index]);
      });
      const response = await fetch(endpoint, { method: "POST", body: data });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || "예열 메시지를 저장하지 못했습니다.");
      }
      const result: Warmup = await response.json();
      images.forEach(image => releasePreview(image.pending));
      setSaved(current => [...current.filter(row => row.days_before !== day), result]);
      setEdits(current => { const next = { ...current }; delete next[day]; return next; });
      toast(`${warmupLabel(day)} 예열 메시지를 저장했습니다.`);
    } catch (error) { toast(error instanceof Error ? error.message : "저장에 실패했습니다.", { tone: "error" }); }
    finally { setSaving(false); }
  }

  return <div className="space-y-4">
    <div role="group" aria-label="예열 메시지 일자" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {warmupDays.map(value => {
        const date = warmupDate(startsAt, value);
        const row = saved.find(item => item.days_before === value);
        return <Button key={value} disabled={saving} aria-pressed={day === value} variant={day === value ? "default" : "outline"}
          className="h-auto flex-col gap-1 py-2" onClick={() => setDay(value)}>
          <span>{warmupLabel(value)}</span>
          {date && <time dateTime={date} className="text-xs">{date.slice(5).replace("-", "/")}</time>}
          <span className="text-xs font-normal">{edits[value] ? "편집 중" : row ? "저장됨" : "기본 문구"}</span>
        </Button>;
      })}
    </div>
    <fieldset disabled={saving} className="space-y-4 rounded-xl border p-4 sm:p-5">
      <h2 className="font-semibold">{warmupLabel(day)} 예열 메시지</h2>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="warmup-image" className="text-sm font-medium">이미지</label>
          <Input id="warmup-image" type="file" multiple disabled={visible.length === imageSlots.length} accept="image/jpeg,image/png,image/webp" aria-describedby="warmup-image-help"
            onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) addFiles(files);
            }} />
          <p id="warmup-image-help" className="text-xs text-muted-foreground">파일 선택 또는 붙여넣기(Ctrl+V) · {visible.length}/3장 · JPG, PNG, WEBP · 장당 최대 4MB</p>
          {visible.map(image => <div key={image.number} className="space-y-1">
            <div className="rounded-md border bg-muted/30 p-2">
              <Image unoptimized src={image.url} width={600} height={400} alt={`${warmupLabel(day)} 예열 이미지 ${image.number}`} className="max-h-48 w-full object-contain" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline"><a href={image.url} download={image.pending?.file.name ?? `${warmupLabel(day)}-${image.number}.webp`} aria-label={`이미지 ${image.number} 다운로드`}>다운로드</a></Button>
              <Button size="sm" variant="ghost" aria-label={`이미지 ${image.number} 제거`} onClick={() => removeImage(image)}>제거</Button>
            </div>
          </div>)}
        </div>
        <label className="grid gap-2 text-sm font-medium">단톡방 문구
          <textarea rows={25} maxLength={30000} value={body} onChange={event => update({ body: event.target.value })}
            className="h-[calc(25lh+2.5rem+5px)] w-full rounded-md border bg-background px-3 py-2 font-normal" />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={!body.trim()} onClick={async () => {
          try { await navigator.clipboard.writeText(body); toast("문구를 복사했습니다."); }
          catch { toast("문구를 복사하지 못했습니다.", { tone: "error" }); }
        }}>문구 복사</Button>
        <Button disabled={(!!entry && !edits[day]) || saving} onClick={save}>{saving ? "저장 중" : "저장"}</Button>
      </div>
    </fieldset>
  </div>;
}
