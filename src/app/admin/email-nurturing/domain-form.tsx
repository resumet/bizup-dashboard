"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { defaultExcludedDomains, parseDomains } from "@/lib/email-nurturing/domains";
import { saveDomains } from "./actions";

export function DomainForm({ initial }: { initial: string[] }) {
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial.join("\n"));
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    try {
      const next = parseDomains(value);
      const removed = saved.filter(d => !next.includes(d));
      if (removed.length && !confirm(removed.join(", ") + " 도메인을 제외 목록에서 삭제할까요? 이후 새 발송 대상에 포함될 수 있습니다.")) return;
      setBusy(true);
      const result = await saveDomains(value);
      if (!result.domains) return toast(result.error, { tone: "error" });
      setSaved(result.domains);
      setValue(result.domains.join("\n"));
      toast("저장했습니다.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "저장하지 못했습니다.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  return <section className="grid gap-4 rounded-xl border bg-card p-6">
    <label htmlFor="domains" className="text-lg font-semibold">이메일 발송 제외 도메인</label>
    <textarea id="domains" className="rounded-md border bg-background p-3 font-mono text-sm"
      rows={7} spellCheck={false} disabled={busy} placeholder="example.com" value={value}
      onChange={e => setValue(e.target.value)} aria-describedby="domain-help" />
    <p id="domain-help" className="text-sm leading-relaxed text-muted-foreground">
      한 줄에 하나씩 입력하거나 쉼표로 구분하세요. 대소문자 구분 없이 정확히 일치하는 도메인만 제외합니다.
      저장하면 모든 강의의 신청 완료·광고·예약·재시도·테스트 이메일에 적용됩니다.
      이미 제외된 예약은 목록에서 도메인을 삭제해도 재발송되지 않습니다.
    </p>
    <div className="flex justify-between gap-2">
      <Button variant="outline" disabled={busy} onClick={() => setValue(defaultExcludedDomains.join("\n"))}>기본값 복원</Button>
      <Button disabled={busy || value === saved.join("\n")} onClick={save}>{busy ? "저장 중" : "저장"}</Button>
    </div>
  </section>;
}
