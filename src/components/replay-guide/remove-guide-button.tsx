"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function RemoveGuideButton({ courseId, revision }: { courseId: string; revision: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/replay-guide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", revision }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || "안내문을 삭제하지 못했습니다.");
      }
      toast("다시보기 안내문을 삭제했습니다.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "안내문을 삭제하지 못했습니다.", { tone: "error" });
    } finally {
      setPending(false);
    }
  }

  return <AlertDialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
    <AlertDialogTrigger asChild>
      <Button type="button" variant="outline" size="icon" className="size-10 shrink-0 text-destructive hover:text-destructive"
        aria-label="안내문 삭제" title="안내문 삭제">
        <Trash2 aria-hidden="true" />
      </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>이 강의의 다시보기 안내문을 삭제할까요?</AlertDialogTitle>
        <AlertDialogDescription>
          초안과 공개본이 모두 삭제되며 복구할 수 없습니다. 기존 링크는 이 강의에서 새 안내문을 공개할 때까지 열리지 않습니다.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
        <AlertDialogAction variant="destructive" disabled={pending} onClick={event => { event.preventDefault(); void remove(); }}>
          {pending ? "삭제 중…" : "삭제"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
