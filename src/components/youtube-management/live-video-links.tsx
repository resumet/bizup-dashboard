"use client";

import { useState } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { openableQuickLink } from "@/lib/course-operations/quick-links";
import type { LiveVideo } from "@/lib/youtube-management/model";

export function LiveVideoLinks({ courseId, initial }: { courseId: string; initial: LiveVideo[] }) {
  const [saved, setSaved] = useState(initial);
  const [rows, setRows] = useState(initial);
  const [saving, setSaving] = useState(false);
  function edit(id: string, field: "name" | "videoUrl" | "note", value: string) {
    setRows(current => current.map(row => row.id === id ? { ...row, [field]: value } : row));
  }
  async function save() {
    setSaving(true);
    try {
      const response = await fetch(`/api/youtube-management/${courseId}/live-videos`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedIds: saved.map(row => row.id), rows }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "영상 링크를 저장하지 못했습니다.");
      setRows(result.rows); setSaved(result.rows);
      toast("라이브 영상 링크를 저장했습니다.");
    } catch (error) { toast(error instanceof Error ? error.message : "영상 링크를 저장하지 못했습니다.", { tone: "error" }); }
    finally { setSaving(false); }
  }
  return <Card>
    <CardHeader className="flex flex-wrap items-center gap-2">
      <CardTitle className="mr-auto">기존 라이브 영상 링크</CardTitle>
      <Button type="button" size="sm" variant="outline" disabled={saving || rows.length >= 50}
        onClick={() => setRows(current => [...current, { id: crypto.randomUUID(), name: "", videoUrl: "", note: "" }])}><Plus />영상 추가</Button>
      <Button type="submit" size="sm" form="live-video-links" disabled={saving || rows === saved}>{saving ? "저장 중…" : "영상 링크 저장"}</Button>
    </CardHeader>
    <CardContent><form id="live-video-links" className="space-y-3" onSubmit={event => { event.preventDefault(); void save(); }}>
      {!rows.length && <p className="text-sm text-muted-foreground">등록된 라이브 영상 링크가 없습니다.</p>}
      {rows.map((row, index) => {
        const url = openableQuickLink(row.videoUrl);
        return <fieldset key={row.id} disabled={saving} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_2fr_1fr_auto_auto] sm:items-end">
          <legend className="sr-only">{index + 1}번 라이브 영상</legend>
          <label className="grid gap-1">이름<Input required maxLength={200} value={row.name} onChange={event => edit(row.id, "name", event.target.value)} /></label>
          <label className="grid gap-1">주소<Input required type="url" maxLength={2000} value={row.videoUrl} onChange={event => edit(row.id, "videoUrl", event.target.value)} /></label>
          <label className="grid gap-1">비고<Input maxLength={500} value={row.note} onChange={event => edit(row.id, "note", event.target.value)} /></label>
          <Button type="button" size="icon" variant="outline" asChild={Boolean(url)} disabled={!url} aria-label={`${index + 1}번 영상 열기`}>
            {url ? <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink /></a> : <ExternalLink />}
          </Button>
          <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label={`${index + 1}번 영상 삭제`}
            onClick={() => setRows(current => current.filter(item => item.id !== row.id))}><Trash2 /></Button>
        </fieldset>;
      })}
    </form></CardContent>
  </Card>;
}
