"use client";

import { useState } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
    <CardContent><form id="live-video-links" onSubmit={event => { event.preventDefault(); void save(); }}>
      <Table aria-label="기존 라이브 영상 링크" className="min-w-[640px] table-fixed">
        <TableHeader><TableRow>
          <TableHead scope="col" className="w-1/4">이름</TableHead>
          <TableHead scope="col">주소</TableHead>
          <TableHead scope="col" className="w-1/4">비고</TableHead>
          <TableHead scope="col" className="w-20 text-center">바로가기</TableHead>
          <TableHead scope="col" className="w-14 text-center">삭제</TableHead>
        </TableRow></TableHeader>
        <TableBody className="[&>tr]:border-b-0">
          {!rows.length && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">등록된 라이브 영상 링크가 없습니다.</TableCell></TableRow>}
          {rows.map((row, index) => {
            const url = openableQuickLink(row.videoUrl);
            const label = `${index + 1}번 영상`;
            return <TableRow key={row.id} id={`live-video-${row.id}`} className="scroll-mt-20 target:bg-accent">
              <TableCell><Input className="h-9" aria-label={label + " 이름"} required disabled={saving} maxLength={200} value={row.name} onChange={event => edit(row.id, "name", event.target.value)} /></TableCell>
              <TableCell><Input className="h-9" aria-label={label + " 주소"} required disabled={saving} type="url" maxLength={2000} value={row.videoUrl} onChange={event => edit(row.id, "videoUrl", event.target.value)} /></TableCell>
              <TableCell><Input className="h-9" aria-label={label + " 비고"} disabled={saving} maxLength={500} value={row.note} onChange={event => edit(row.id, "note", event.target.value)} /></TableCell>
              <TableCell className="text-center"><Button type="button" size="icon-sm" variant="outline" asChild={Boolean(url)} disabled={!url} aria-label={label + " 열기"}>
                {url ? <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink /></a> : <ExternalLink />}
              </Button></TableCell>
              <TableCell className="text-center"><Button type="button" size="icon-sm" variant="ghost" disabled={saving} className="text-destructive" aria-label={label + " 삭제"}
                onClick={() => setRows(current => current.filter(item => item.id !== row.id))}><Trash2 /></Button></TableCell>
            </TableRow>;
          })}
        </TableBody>
      </Table>
    </form></CardContent>
  </Card>;
}
