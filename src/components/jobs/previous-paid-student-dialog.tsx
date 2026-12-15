"use client";

import { useState } from "react";
import { History, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type HistoryItem = { courseId: string; courseName: string; cohort: string; instructorName: string; status: string };

export function PreviousPaidStudentDialog({ courseId, name, phone, email }: { courseId: string; name: string; phone?: string; email?: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState("");
  async function loadHistory() {
    setLoading(true); setError("");
    try { const response = await fetch(`/api/course-operations/${encodeURIComponent(courseId)}/paid-students/history?name=${encodeURIComponent(name)}&phone=${encodeURIComponent(phone ?? "")}&email=${encodeURIComponent(email ?? "")}`, { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.message || "이전 수강 이력을 조회하지 못했습니다."); setItems(body.items ?? []); }
    catch (error) { setError(error instanceof Error ? error.message : "이전 수강 이력을 조회하지 못했습니다."); }
    finally { setLoading(false); }
  }
  return <Dialog open={open} onOpenChange={(nextOpen) => { setOpen(nextOpen); if (nextOpen) void loadHistory(); }}>
    <DialogTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`${name || "수강생"} 다른 강의 유료수강 이력 확인`}><History className="size-3.5" /></Button></DialogTrigger>
    <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{name || "수강생"}님의 다른 강의 유료수강 이력</DialogTitle></DialogHeader>
      {loading && <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />확인 중입니다.</p>}
      {error && <p className="py-4 text-sm text-destructive" role="alert">{error}</p>}
      {!loading && !error && items && (items.length ? <div className="divide-y rounded-lg border">{items.map(item => <div key={item.courseId} className="flex items-center justify-between gap-3 px-3 py-3"><span className="min-w-0 truncate font-medium">{item.cohort ? `(${item.cohort}기) ` : ""}{item.instructorName ? `${item.instructorName} - ` : ""}{item.courseName}</span><Badge variant="secondary">유료수강</Badge></div>)}</div> : <p className="py-6 text-center text-sm text-muted-foreground">다른 강의의 유료수강 이력이 없습니다.</p>)}
    </DialogContent>
  </Dialog>;
}
