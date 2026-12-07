"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import type { ContractInquiry, ContractSelection } from "@/lib/contracts/inquiries";

const dateTime = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
const documentBody = () => document.querySelector("#contract-print-root .contract-template-content");

function selectedPassage(): ContractSelection | null {
  const body = documentBody();
  const selection = window.getSelection();
  if (!body || !selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!body.contains(range.commonAncestorContainer)) return null;
  const quote = range.toString();
  if (!quote.trim()) return null;
  const before = document.createRange();
  before.selectNodeContents(body);
  before.setEnd(range.startContainer, range.startOffset);
  return { quote, start: before.toString().length };
}

function locatePassage(start: number, quote: string) {
  const body = documentBody();
  if (!body || body.textContent?.slice(start, start + quote.length) !== quote) return false;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = offset + (node.textContent?.length ?? 0);
    if (offset <= start && start < end) range.setStart(node, start - offset);
    if (offset < start + quote.length && start + quote.length <= end) {
      range.setEnd(node, start + quote.length - offset);
      range.startContainer.parentElement?.scrollIntoView({ block: "center" });
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return true;
    }
    offset = end;
  }
  return false;
}

type Draft = { parentId: string; quote: string } | ContractSelection;
type Props = { rows: ContractInquiry[] } & ({ code: string } | { contractId: string });

export function ContractInquiries(props: Props) {
  const router = useRouter();
  const publicView = "code" in props;
  const [selection, setSelection] = useState<ContractSelection | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");
  const [requestId, setRequestId] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!publicView || draft) return;
    const update = () => setSelection(selectedPassage());
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, [draft, publicView]);
  function compose(value: Draft) {
    if (!("parentId" in value) && value.quote.length > 2000) {
      toast("문의할 문구를 2,000자 이내로 선택해 주세요.", { tone: "info" });
      return;
    }
    setDraft(value);
    setSelection(null);
    setMessage("");
    setRequestId(crypto.randomUUID());
  }
  async function send() {
    if (!draft || !message.trim() || saving) return;
    setSaving(true);
    try {
      const endpoint = "code" in props ? `/api/public/contracts/${props.code}/inquiries` : `/api/contracts/${props.contractId}/inquiries`;
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: requestId, message: message.trim(), ...("parentId" in draft ? { parentId: draft.parentId } : draft) }) });
      if (!response.ok) throw new Error((await response.json()).message || "등록하지 못했습니다.");
      toast(publicView ? "문의를 등록했습니다." : "답변을 등록했습니다.");
      setDraft(null);
      router.refresh();
    } catch (e) { toast(e instanceof Error ? e.message : "등록하지 못했습니다.", { tone: "error" }); }
    finally { setSaving(false); }
  }
  const threads = props.rows.filter((r) => !r.parent_id).reverse();
  const replies = new Map<string, ContractInquiry[]>();
  for (const row of props.rows) {
    if (!row.parent_id) continue;
    const items = replies.get(row.parent_id) ?? [];
    items.push(row);
    replies.set(row.parent_id, items);
  }
  return <section id="contract-inquiries" className="space-y-4 rounded-xl border bg-white p-4 sm:p-6 print:hidden">
    <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">계약서 문의 ({threads.length.toLocaleString("ko-KR")})</h2>
      <Button size="sm" variant="ghost" onClick={() => router.refresh()}><RefreshCw />새로고침</Button></div>
    {publicView && <p className="text-sm text-muted-foreground">문의와 답변은 이 계약서의 공유 주소를 가진 사람이 볼 수 있습니다.</p>}
    {!threads.length && <p className="text-sm text-muted-foreground">등록된 문의가 없습니다.</p>}
    {threads.map((thread) => <article key={thread.id} className="space-y-3 rounded-lg border p-4">
      <blockquote className="whitespace-pre-wrap break-words border-l-2 border-slate-400 bg-slate-50 px-3 py-2 text-sm">{thread.quote}</blockquote>
      <Button size="sm" variant="link" className="h-auto p-0" onClick={() => {
        if (!locatePassage(thread.quote_start!, thread.quote!)) toast("본문에서 해당 문구를 찾지 못했습니다.", { tone: "info" });
      }}>본문 위치 보기</Button>
      {[thread, ...(replies.get(thread.id) ?? [])].map((row) => <div key={row.id} className={row.author_role === "admin" ? "rounded-lg bg-blue-50 p-3" : "py-1"}>
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground"><strong>{row.author_role === "admin" ? "관리자 답변" : row.parent_id ? "추가 문의" : "열람자 문의"}</strong>
          <time dateTime={row.created_at}>{dateTime.format(new Date(row.created_at))}</time></div>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{row.message}</p>
      </div>)}
      <Button variant="outline" size="sm" onClick={() => compose({ parentId: thread.id, quote: thread.quote! })}>{publicView ? "추가 문의" : "답변하기"}</Button>
    </article>)}
    {publicView && selection && !draft && <div className="fixed inset-x-0 bottom-6 z-40 flex justify-center pointer-events-none">
      <Button className="pointer-events-auto shadow-lg" onPointerDown={(e) => e.preventDefault()} onClick={() => compose(selection)}><MessageSquare />선택한 문구 문의하기</Button>
    </div>}
    <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !saving) setDraft(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-auto">
        <DialogHeader><DialogTitle>{publicView ? "문의하기" : "답변하기"}</DialogTitle>
          <DialogDescription>이 계약서의 공유 주소에서 대화를 확인할 수 있습니다.</DialogDescription></DialogHeader>
        <blockquote className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded bg-muted p-3 text-sm">{draft?.quote}</blockquote>
        <label className="space-y-2 text-sm font-medium"><span>{publicView ? "문의 내용" : "답변 내용"}</span>
          <Textarea autoFocus maxLength={3000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} disabled={saving} /></label>
        <Button onClick={() => void send()} disabled={saving || !message.trim()}>{saving ? "등록 중" : publicView ? "문의 등록" : "답변 등록"}</Button>
      </DialogContent>
    </Dialog>
  </section>;
}
