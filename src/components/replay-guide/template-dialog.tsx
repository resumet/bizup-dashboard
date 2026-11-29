"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { ReplayGuide } from "@/lib/replay-guide/model";

type Template = { id: string; name: string };
type Props = {
  api: string;
  draft: ReplayGuide;
  busy: boolean;
  onApply: (id: string, onSuccess: () => void) => Promise<void>;
};

export function GuideTemplateDialog({ api, draft, busy, onApply }: Props) {
  const [mode, setMode] = useState<"register" | "load" | null>(null);
  const [name, setName] = useState("");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [registering, setRegistering] = useState(false);
  const locked = registering || busy;

  async function list() {
    setMode("load");
    setLoading(true);
    setLoadError(false);
    setSelected("");
    try {
      const response = await fetch(`${api}/templates`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      setTemplates(await response.json());
    } catch {
      setLoadError(true);
    } finally { setLoading(false); }
  }

  async function register() {
    setRegistering(true);
    try {
      const response = await fetch(`${api}/templates`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), draft }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || "안내문 템플릿을 등록하지 못했습니다.");
      }
      toast("안내문을 템플릿으로 등록했습니다.");
      setMode(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "안내문 템플릿을 등록하지 못했습니다.", { tone: "error" });
    } finally { setRegistering(false); }
  }

  return <>
    <Button variant="outline" disabled={busy} onClick={() => { setName(draft.title.slice(0, 120)); setMode("register"); }}>템플릿으로 등록</Button>
    <Button variant="outline" disabled={busy || loading} onClick={() => void list()}>템플릿 불러오기</Button>
    <Dialog open={mode !== null} onOpenChange={open => { if (!open && !locked) setMode(null); }}>
      <DialogContent showCloseButton={!locked}>
        <DialogHeader>
          <DialogTitle>{mode === "register" ? "템플릿으로 등록" : "템플릿 불러오기"}</DialogTitle>
          <DialogDescription>{mode === "register"
            ? "현재 편집 중인 안내문을 이 워크스페이스의 다른 강의에서도 사용할 수 있게 저장합니다."
            : "선택한 템플릿의 제목, 본문, 이미지와 링크로 현재 초안을 교체합니다. 공개하려면 편집 내용 공개를 눌러 주세요."}</DialogDescription>
        </DialogHeader>
        {mode === "register" ? <label className="grid gap-2 text-sm">템플릿 이름
          <Input autoFocus maxLength={120} value={name} disabled={locked} onChange={event => setName(event.target.value)} />
        </label> : loading ? <p role="status">템플릿을 불러오는 중…</p>
          : loadError ? <div role="alert">템플릿 목록을 불러오지 못했습니다. <Button variant="outline" onClick={() => void list()}>다시 시도</Button></div>
          : !templates.length ? <p>등록된 안내문 템플릿이 없습니다.</p>
          : <label className="grid gap-2 text-sm">안내문 템플릿
            <select className="w-full rounded-md border bg-background p-2" value={selected} disabled={locked} onChange={event => setSelected(event.target.value)}>
              <option value="">템플릿 선택</option>
              {templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
          </label>}
        <DialogFooter>
          <Button variant="outline" disabled={locked} onClick={() => setMode(null)}>취소</Button>
          {mode === "register" ? <Button disabled={locked || !name.trim()} onClick={() => void register()}>등록</Button>
            : <Button disabled={locked || loading || loadError || !selected} onClick={() => void onApply(selected, () => setMode(null))}>초안에 적용</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
