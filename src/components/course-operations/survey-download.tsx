"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function SurveyDownload({ courseId, empty }: { courseId: string; empty: boolean }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/chat-room-info/responses`, { cache: "no-store" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || "다운로드에 실패했습니다.");
      const filename = response.headers.get("Content-Disposition")?.split("UTF-8''")[1];
      if (!filename) throw new Error("로그인 상태를 확인해 주세요.");
      const link = document.createElement("a");
      link.download = decodeURIComponent(filename);
      link.href = URL.createObjectURL(await response.blob());
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (error) {
      toast(error instanceof Error ? error.message : "다운로드에 실패했습니다.", { tone: "error" });
    } finally { setBusy(false); }
  }
  return <Button size="sm" disabled={empty || busy} onClick={download}><Download />{busy ? "파일 생성 중…" : "전체 엑셀 다운로드"}</Button>;
}
