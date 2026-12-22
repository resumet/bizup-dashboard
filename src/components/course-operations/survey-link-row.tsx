"use client";

import { useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { issueCourseShortLink, ShortLinkIssueError } from "@/lib/short-links/browser";
import { SURVEY_SHORT_LINKS, type SurveyLinkField } from "@/lib/short-links/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { LinkActions } from "./link-actions";

export function SurveyLinkRow({ courseId, field, url, shortUrl, disabled, onIssued }: {
  courseId: string; field: SurveyLinkField; url: string; shortUrl: string | null;
  disabled: boolean; onIssued: (shortUrl: string) => void;
}) {
  const { label } = SURVEY_SHORT_LINKS[field];
  const [busy, setBusy] = useState(false);
  const retry = useRef<{ idempotencyKey: string; reviewToken?: string } | null>(null);
  async function issue() {
    if (busy || disabled || shortUrl) return;
    setBusy(true);
    try {
      retry.current ??= { idempotencyKey: crypto.randomUUID() };
      const request = () => issueCourseShortLink({ course_id: courseId, field, destination_url: url, ...retry.current! });
      const result = await request().catch(error => {
        if (!(error instanceof ShortLinkIssueError && error.reviewToken)) throw error;
        const existing = error.existingLinks.map(link => link.shortUrl).join("\n");
        retry.current = null;
        if (!window.confirm([error.message, existing, label + "를 추가로 발급할까요?"].filter(Boolean).join("\n"))) return null;
        retry.current = { idempotencyKey: crypto.randomUUID(), reviewToken: error.reviewToken };
        return request();
      });
      if (!result) return;
      retry.current = null;
      onIssued(result.short_url);
      toast(result.existing ? "기존 단축 링크를 불러왔습니다." : "단축 링크를 발급하고 저장했습니다.");
    } catch (error) {
      if (error instanceof ShortLinkIssueError && error.status < 500 && error.status !== 429) retry.current = null;
      toast(error instanceof Error ? error.message : "단축 링크 발급에 실패했습니다.", { tone: "error" });
    } finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Label htmlFor={field}>{label}</Label>
      {!shortUrl && <Button type="button" size="sm" variant="outline" disabled={busy || disabled} onClick={issue}>
        <Link2 />{busy ? "발급 중…" : "bizup.im 단축링크 만들기"}
      </Button>}
    </div>
    <div className="flex items-center gap-2">
      <Input id={field} className="min-w-0 flex-1" readOnly value={shortUrl || url} />
      <LinkActions value={shortUrl || url} label={label} />
    </div>
    {shortUrl && <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer">원본 주소</summary>
      <div className="mt-2 flex items-center gap-2"><span className="min-w-0 flex-1 break-all">{url}</span>
        <LinkActions value={url} label={label + " 원본"} />
      </div>
    </details>}
  </div>;
}
