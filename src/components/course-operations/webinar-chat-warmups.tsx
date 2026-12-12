"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { validateWarmupImage, warmupDate, warmupDays, warmupLabel, type Warmup } from "@/lib/webinar-messages/warmups";

type Edit = { body?: string; image?: { file: File; url: string } | null };

export function WebinarChatWarmups({ courseId, startsAt, initial }: { courseId: string; startsAt: string | null; initial: Warmup[] }) {
  const [day, setDay] = useState<number>(5);
  const [saved, setSaved] = useState(initial);
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [saving, setSaving] = useState(false);
  const entry = saved.find(row => row.days_before === day);
  const edit = edits[day] ?? {};
  const body = edit.body ?? entry?.body ?? "";
  const dirty = body !== (entry?.body ?? "") || (edit.image === null ? Boolean(entry?.has_image) : Boolean(edit.image));
  const endpoint = `/api/course-operations/${courseId}/webinar-messages/warmups/${day}`;
  const previewUrls = useRef(new Map<number, string>());
  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, []);
  const imageUrl = edit.image ? edit.image.url
    : edit.image !== null && entry?.has_image ? endpoint + "?v=" + entry.revision : "";

  function releasePreview() {
    const url = previewUrls.current.get(day);
    if (url) URL.revokeObjectURL(url);
    previewUrls.current.delete(day);
  }
  function update(patch: Edit) {
    setEdits(current => {
      const next = { ...current };
      const value = { ...current[day], ...patch };
      if (value.body === (entry?.body ?? "")) delete value.body;
      if (value.image === null && !entry?.has_image) delete value.image;
      if (value.body === undefined && value.image === undefined) delete next[day];
      else next[day] = value;
      return next;
    });
  }
  function selectImage(file: File | null) {
    if (file) validateWarmupImage(file);
    releasePreview();
    if (file) {
      const url = URL.createObjectURL(file);
      previewUrls.current.set(day, url);
      update({ image: { file, url } });
    } else update({ image: null });
  }
  async function save() {
    setSaving(true);
    try {
      const data = new FormData();
      data.set("body", body);
      data.set("revision", String(entry?.revision ?? 0));
      data.set("imageAction", edit.image === null ? "remove" : edit.image ? "replace" : "keep");
      if (edit.image) data.set("image", edit.image.file);
      const response = await fetch(endpoint, { method: "POST", body: data });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || "예열 메시지를 저장하지 못했습니다.");
      }
      const result: Warmup = await response.json();
      releasePreview();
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
          <span className="text-xs font-normal">{edits[value] ? "편집 중" : row?.body || row?.has_image ? "작성됨" : "미작성"}</span>
        </Button>;
      })}
    </div>
    <fieldset disabled={saving} className="space-y-4 rounded-xl border p-4 sm:p-5">
      <h2 className="font-semibold">{warmupLabel(day)} 예열 메시지</h2>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="warmup-image" className="text-sm font-medium">이미지</label>
          <Input id="warmup-image" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="warmup-image-help"
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              try { selectImage(file); }
              catch (error) { toast(error instanceof Error ? error.message : "이미지를 확인해 주세요.", { tone: "error" }); }
            }} />
          <p id="warmup-image-help" className="text-xs text-muted-foreground">JPG, PNG, WEBP · 최대 4MB</p>
          {imageUrl && <>
            <div className="rounded-md border bg-muted/30 p-2">
              <Image unoptimized src={imageUrl} width={600} height={400} alt={warmupLabel(day) + " 예열 이미지"} className="max-h-72 w-full object-contain" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline"><a href={imageUrl} download={edit.image?.file.name ?? warmupLabel(day) + ".webp"}>이미지 다운로드</a></Button>
              <Button size="sm" variant="ghost" onClick={() => selectImage(null)}>이미지 제거</Button>
            </div>
          </>}
        </div>
        <label className="grid gap-2 text-sm font-medium">단톡방 문구
          <textarea rows={10} maxLength={30000} value={body} onChange={event => update({ body: event.target.value })}
            className="w-full rounded-md border bg-background px-3 py-2 font-normal" />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={!body.trim()} onClick={async () => {
          try { await navigator.clipboard.writeText(body); toast("문구를 복사했습니다."); }
          catch { toast("문구를 복사하지 못했습니다.", { tone: "error" }); }
        }}>문구 복사</Button>
        <Button disabled={!dirty || saving} onClick={save}>{saving ? "저장 중" : "저장"}</Button>
      </div>
    </fieldset>
  </div>;
}
