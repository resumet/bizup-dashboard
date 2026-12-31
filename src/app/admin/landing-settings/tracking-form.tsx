"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { parseGtmInput } from "@/lib/course-ad-landings/gtm";
import { saveLandingGtm } from "./actions";

export function TrackingForm({ initialId }: { initialId: string }) {
  const [saved, setSaved] = useState(initialId);
  const [value, setValue] = useState(initialId);
  const [busy, setBusy] = useState(false);
  const id = parseGtmInput(value);

  async function save() {
    if (busy || id === null || id === saved) return;
    if (!id && !confirm("bizupclass.net 전체 페이지에서 GTM 추적을 중단할까요?")) return;
    setBusy(true);
    try {
      const result = await saveLandingGtm(id);
      if (result.containerId === undefined) return toast(result.error, { tone: "error" });
      setSaved(result.containerId);
      setValue(result.containerId);
      toast("저장했습니다.");
    } catch {
      toast("설정을 저장하지 못했습니다. 다시 시도해 주세요.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return <section className="grid gap-4 rounded-xl border bg-card p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label htmlFor="gtm" className="text-lg font-semibold">Google 태그 관리자 (GTM)</label>
      <span className="text-sm text-muted-foreground">현재 적용 · {saved || "미설정"}</span>
    </div>
    <textarea id="gtm" rows={4} className="w-full rounded-md border bg-background p-3 font-mono text-sm" disabled={busy}
      placeholder="GTM-XXXXXXX 또는 Google 태그 관리자 설치 코드" maxLength={8192}
      aria-invalid={id === null} value={value} onChange={e=>setValue(e.target.value)} />
    {id === null ? <p role="alert" className="text-sm text-destructive">GTM으로 시작하는 컨테이너 ID 한 개를 입력해 주세요.</p> :
      <p className="text-sm text-muted-foreground">저장하면 bizupclass.net의 메인, 국내매체·구글 랜딩, 출석부, 챌린지 등 모든 페이지에 {id ? id+" 추적을 적용합니다." : "적용된 추적을 중단합니다."}</p>}
    <div className="flex justify-end gap-2">
      <Button variant="outline" disabled={busy || !value} onClick={()=>setValue("")}>입력값 지우기</Button>
      <Button disabled={busy || id === null || id === saved} onClick={save}>{busy ? "저장 중" : "저장"}</Button>
    </div>
  </section>;
}
