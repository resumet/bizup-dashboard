"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { isDriveFolderLink } from "@/lib/post-sales/model";

type CheckResult = { accessible: boolean; message: string };

export function GiftFolderField({ courseId, initialUrl, feedback, onSave, onBlur }: {
  courseId: string; initialUrl: string; feedback: ReactNode;
  onSave: (url: string) => void; onBlur: () => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [touched, setTouched] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const active = useRef<AbortController | null>(null);
  const value = url.trim();
  const valid = isDriveFolderLink(value);
  const invalid = touched && !!value && !valid;
  useEffect(() => () => active.current?.abort(), []);

  async function checkAccess() {
    if (!valid || active.current) return;
    const request = new AbortController();
    active.current = request;
    setChecking(true);
    setResult(null);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/post-sales`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: request.signal,
        body: JSON.stringify({ action: "check-drive", url: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "폴더 권한을 확인하지 못했습니다.");
      if (!request.signal.aborted) setResult(data);
    } catch (error) {
      if (!request.signal.aborted) toast(error instanceof Error ? error.message : "다시 시도해 주세요.", { tone: "error" });
    } finally {
      if (active.current === request && !request.signal.aborted) {
        active.current = null;
        setChecking(false);
      }
    }
  }

  return <div className="mb-4 grid gap-2">
    <Label htmlFor="paid-gift-folder">선물 드라이브 폴더</Label>
    <div className="flex flex-wrap items-center gap-2">
      <Input id="paid-gift-folder" type="url" maxLength={2048} className="min-w-48 flex-1"
        placeholder="Google 드라이브 폴더 공유 주소" value={url} aria-invalid={invalid}
        aria-describedby={invalid ? "paid-gift-folder-error" : undefined}
        onChange={event => {
          const next = event.target.value;
          active.current?.abort();
          active.current = null;
          setChecking(false);
          setResult(null);
          setUrl(next);
          if (!next.trim() || isDriveFolderLink(next.trim())) onSave(next.trim());
        }}
        onBlur={() => { setTouched(true); onBlur(); }} />
      {valid && <Button asChild variant="outline" size="sm"><a href={value} target="_blank" rel="noopener noreferrer">폴더 열기</a></Button>}
      <Button type="button" variant="outline" size="sm" disabled={!valid || checking} onClick={checkAccess}>
        {checking ? "확인 중…" : "접속 권한 확인"}
      </Button>
    </div>
    {invalid && <p id="paid-gift-folder-error" className="text-sm text-destructive">Google 드라이브 폴더의 공유 주소를 입력해 주세요.</p>}
    {feedback}
    {result && <p role="status" className={result.accessible ? "text-sm text-green-700 dark:text-green-400" : "text-sm text-amber-700 dark:text-amber-400"}>{result.message}</p>}
  </div>;
}
