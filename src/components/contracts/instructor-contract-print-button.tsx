"use client";

import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";

export function InstructorContractPrintButton({ filename }: { filename: string }) {
  function printContract() {
    const previousTitle = document.title;
    window.addEventListener("afterprint", () => { document.title = previousTitle; }, { once: true });
    // The browser adds the extension when saving the printed document as a PDF.
    document.title = filename.slice(0, -".pdf".length);
    window.print();
  }

  return (
    <Button type="button" onClick={printContract}>
      <Download aria-hidden="true" />
      PDF로 출력하기
    </Button>
  );
}
