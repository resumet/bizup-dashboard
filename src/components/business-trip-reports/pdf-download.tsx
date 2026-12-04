"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function TripPdfDownload({ title }: { title: string }) {
  const [preparing, setPreparing] = useState(false);

  async function printReport() {
    const report = document.getElementById("trip-report-paper");
    if (!report || preparing) return;
    setPreparing(true);
    try {
      await Promise.all([
        document.fonts.ready,
        ...Array.from(report.querySelectorAll("img"), image => {
          image.loading = "eager";
          return image.decode();
        }),
      ]);
      const previousTitle = document.title;
      window.addEventListener("afterprint", () => { document.title = previousTitle; }, { once: true });
      document.title = title;
      window.print();
    } catch {
      toast("보고서를 인쇄할 수 없습니다. 영수증 이미지가 열리는지 확인한 뒤 다시 시도해 주세요.", { tone: "error" });
    } finally {
      setPreparing(false);
    }
  }

  return <Button type="button" variant="outline" disabled={preparing} onClick={printReport}>
    {preparing ? "PDF 준비 중…" : "PDF 저장"}
  </Button>;
}
