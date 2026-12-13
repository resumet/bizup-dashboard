"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { savePolicy } from "./actions";

export function PolicyEditor({ slug, title, body, revision }: {
  slug: string; title: string; body: string; revision: string;
}) {
  const [draft, setDraft] = useState(body);
  const [saved, setSaved] = useState({ body, revision });
  const [pending, setPending] = useState(false);
  async function save() {
    setPending(true);
    try {
      const result = await savePolicy(slug, saved.revision, draft);
      if (result.revision) {
        setSaved({ body: draft, revision: result.revision });
        toast("저장했습니다.");
      } else toast(result.error ?? "저장하지 못했습니다.", { tone: "error" });
    } catch {
      toast("저장하지 못했습니다. 다시 시도해 주세요.", { tone: "error" });
    } finally {
      setPending(false);
    }
  }
  return <details className="rounded-lg border p-4">
    <summary className="cursor-pointer font-semibold">{title}</summary>
    <textarea aria-label={title} className="mt-4 min-h-96 w-full rounded-md border p-3 text-sm leading-6"
      value={draft} disabled={pending} onChange={event => setDraft(event.target.value)} />
    <div className="mt-3 flex items-center justify-between">
      <a href={"/public/policies/" + slug} target="_blank" rel="noreferrer" className="text-sm underline">공개 페이지 보기</a>
      <Button disabled={pending || !draft.trim() || draft === saved.body} onClick={save}>{pending ? "저장 중" : "저장"}</Button>
    </div>
  </details>;
}
