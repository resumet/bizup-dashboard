"use client";

import { Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { openableQuickLink } from "@/lib/course-operations/quick-links";

export function LinkActions({ value, label }: { value: string; label: string }) {
  const text = value.trim();
  const href = openableQuickLink(text);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} 복사했습니다.`);
    } catch {
      toast("링크를 복사하지 못했습니다. 브라우저의 클립보드 권한을 확인해 주세요.", { tone: "error" });
    }
  }

  return <>
    <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={`${label} 복사`} title={`${label} 복사`} disabled={!text} onClick={() => void copyLink()}><Copy /></Button>
    <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={`${label} 열기`} title={`${label} 열기`} disabled={!href} asChild={Boolean(href)}>
      {href ? <a href={href} target="_blank" rel="noopener noreferrer"><ExternalLink /></a> : <span><ExternalLink /></span>}
    </Button>
  </>;
}
