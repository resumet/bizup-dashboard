"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  receiptUrl,
  type TripDocument,
} from "@/lib/business-trip-reports/document";

export function TripPdfDownload({
  reportId,
  title,
  doc,
  cost,
}: {
  reportId: string;
  title: string;
  doc: TripDocument;
  cost: number;
}) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const [{ buildTripPdf }, font] = await Promise.all([
        import("@/lib/business-trip-reports/pdf"),
        fetch("/fonts/NanumMyeongjo-Regular.ttf"),
      ]);
      if (!font.ok) throw new Error("PDF 글꼴을 불러오지 못했습니다.");
      const bytes = await buildTripPdf(
        doc,
        cost,
        new Uint8Array(await font.arrayBuffer()),
        async (key) => {
          const response = await fetch(receiptUrl(reportId, key));
          if (!response.ok)
            throw new Error("영수증 이미지를 불러오지 못했습니다.");
          const bitmap = await createImageBitmap(await response.blob());
          try {
            const canvas = document.createElement("canvas");
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext("2d")!;
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bitmap, 0, 0);
            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, "image/jpeg", 0.9),
            );
            if (!blob) throw new Error("영수증을 PDF로 변환하지 못했습니다.");
            return new Uint8Array(await blob.arrayBuffer());
          } finally {
            bitmap.close();
          }
        },
      );
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title.replace(/[\\/:*?"<>|]/g, "_")}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast(e instanceof Error ? e.message : "PDF를 저장하지 못했습니다.", {
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button type="button" variant="outline" disabled={busy} onClick={download}>
      {busy ? "PDF 만드는 중…" : "PDF 저장"}
    </Button>
  );
}
