"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/toast";

export function DeleteGuideButton({ id, title, published, updatedAt, shareRevision }: {
  id: string; title: string; published: boolean; updatedAt: string; shareRevision: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  async function remove() {
    setDeleting(true);
    try {
      const response = await fetch(`/api/guide-pages/${id}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updatedAt, shareRevision, confirmedPublic: published }),
      });
      if (!response.ok) {
        if (response.status === 409) { setOpen(false); router.refresh(); }
        throw new Error((await response.json()).message ?? "삭제하지 못했습니다.");
      }
      toast("안내 문서를 삭제했습니다.");
      setOpen(false);
      router.refresh();
    } catch (error) { toast(error instanceof Error ? error.message : "삭제하지 못했습니다.", { tone: "error" }); }
    finally { setDeleting(false); }
  }
  return <AlertDialog open={open} onOpenChange={value => { if (!deleting) setOpen(value); }}>
    <AlertDialogTrigger asChild><Button type="button" size="sm" variant="ghost" aria-label={`${title} 삭제`}><Trash2 />삭제</Button></AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{published ? "공개 중인 안내 문서를 삭제할까요?" : "안내 문서를 삭제할까요?"}</AlertDialogTitle>
        <AlertDialogDescription>‘{title}’ 문서는 삭제하면 복구할 수 없습니다. {published && "공유한 링크로도 더 이상 열 수 없습니다."}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={deleting}>취소</AlertDialogCancel>
        <AlertDialogAction variant="destructive" disabled={deleting} onClick={event => { event.preventDefault(); void remove(); }}>
          {deleting ? "삭제 중…" : "삭제"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
