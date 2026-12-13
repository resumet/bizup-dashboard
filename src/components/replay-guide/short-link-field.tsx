"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import { LinkActions } from "@/components/course-operations/link-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const label = "다시보기 안내문 짧은 주소";
const inputId = "course-link-replayGuideShortLink";

type Connection = "connected" | "unlinked" | "error";

export function ReplayGuideShortLinkField({ courseId, publicUrl, value, disabled, issuing, onChange, onIssue }: {
  courseId: string; publicUrl: string; value: string; disabled: boolean; issuing: boolean;
  onChange: (value: string) => void; onIssue: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [connection, setConnection] = useState<{ key: string; status: Connection } | null>(null);
  const needsCheck = !!publicUrl && !value.trim();
  const key = JSON.stringify([courseId, publicUrl, attempt]);
  const status = connection?.key === key ? connection.status : "loading";

  useEffect(() => {
    if (!needsCheck || !container.current) return;
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch(`/api/course-operations/${courseId}/short-links?field=replayGuideShortLink`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (typeof result?.connected !== "boolean") throw new Error();
        if (!controller.signal.aborted) setConnection({ key, status: result.connected ? "connected" : "unlinked" });
      } catch {
        if (!controller.signal.aborted) setConnection({ key, status: "error" });
      }
    }
    // Other sections can be used without waiting on the remote course directory.
    const observer = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer?.disconnect();
        void check();
      }
    }) : null;
    if (observer) observer.observe(container.current);
    else void check();
    return () => { controller.abort(); observer?.disconnect(); };
  }, [courseId, key, needsCheck]);

  let hint = "";
  if (!value.trim()) {
    if (!publicUrl) hint = "안내문을 공개한 후 발급할 수 있습니다.";
    else if (status === "unlinked") hint = "bizup.im에 강의를 연결한 후 발급할 수 있습니다.";
    else if (status === "error") hint = "bizup.im 강의 연결을 확인하지 못했습니다.";
  }
  return <div ref={container} className="grid min-w-0 content-start gap-2">
    <Label htmlFor={inputId}>{label}</Label>
    <div className="flex min-w-0 items-center gap-2">
      <Input id={inputId} className="h-10 min-w-0 flex-1" type="url" inputMode="url" maxLength={2000}
        placeholder="https://" value={value} onChange={event => onChange(event.target.value)} />
      <LinkActions value={value} label={label} />
      <Button type="button" variant="outline" size="icon" aria-label={`${label} 발급`} title={hint || `${label} 발급`}
        aria-describedby={hint ? `${inputId}-help` : undefined} aria-busy={issuing || (needsCheck && status === "loading")}
        disabled={disabled || !needsCheck || status !== "connected"} onClick={onIssue}>
        {issuing ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Link2 aria-hidden="true" />}
      </Button>
    </div>
    {hint && <p id={`${inputId}-help`} className="text-xs text-muted-foreground">{hint}
      {needsCheck && <button type="button" className="ml-1 underline underline-offset-2" onClick={() => setAttempt(current => current + 1)}>다시 확인</button>}
    </p>}
  </div>;
}
