"use client";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { GuideMode } from "@/lib/guide-pages/input";

export function NewGuideButton() {
  const router = useRouter();
  function start(mode: GuideMode) {
    router.push(`/services/guide-pages/${crypto.randomUUID()}?new=1&mode=${mode}`);
  }
  return <Dialog>
    <DialogTrigger asChild><Button><Plus />새 안내 문서</Button></DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>작성 모드 선택</DialogTitle>
        <DialogDescription>문서를 만든 후에는 작성 모드를 변경할 수 없습니다.</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="outline" onClick={() => start("rich")}>일반 입력</Button>
        <Button variant="outline" onClick={() => start("html")}>HTML 입력</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
