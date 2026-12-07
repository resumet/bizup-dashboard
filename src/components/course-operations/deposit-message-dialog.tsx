"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatTemplateSelectionLabel } from "@/lib/messages/shoong-guide";
import { toast } from "@/components/ui/toast";
import { defaultDepositCode, depositStatuses, koreaMinute, prepareDepositMessage,
  type DepositAccount, type DepositHistory, type DepositTemplate } from "@/lib/course-orders/deposit-reminder";
import { formatOrderStudentPhone } from "@/lib/course-orders/student-roster";
import type { SavedCourseOrder } from "@/lib/course-orders/types";

export type DepositPanel = { mode: "account"; row: SavedCourseOrder } | { mode: "preview" | "history" };
const titles = { account: "입금 계좌와 기한", preview: "입금대기자 문자보내기", history: "입금 안내 문자 발송내역" };
async function read<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? "요청을 처리하지 못했습니다.");
  return data;
}
const errorText = (error: unknown) => error instanceof Error ? error.message : "요청을 처리하지 못했습니다.";

export function DepositMessageDialog({ panel, courseId, courseName, orders, close, saved }: {
  panel: DepositPanel; courseId: string; courseName: string; orders: SavedCourseOrder[]; close: () => void;
  saved: (id: string, deposit: DepositAccount, updatedAt: string) => void;
}) {
  const initial = panel.mode === "account" ? panel.row.deposit : undefined;
  const [bank, setBank] = useState(initial?.bank ?? "");
  const [account, setAccount] = useState(initial?.account ?? "");
  const [deadline, setDeadline] = useState(initial?.deadline ? koreaMinute(initial.deadline) : "");
  const [templates, setTemplates] = useState<DepositTemplate[]>([]);
  const [previewTime] = useState(() => Date.now());
  const [code, setCode] = useState("");
  const [manual, setManual] = useState<Record<string, Record<string, string>>>({});
  const template = templates.find(item => item.code === code);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [loading, setLoading] = useState(panel.mode !== "account");
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);
  const [history, setHistory] = useState<{ rows: DepositHistory[]; hasMore: boolean }>({ rows: [], hasMore: false });
  const endpoint = `/api/course-operations/${courseId}/orders/deposit-messages`;
  useEffect(() => {
    if (panel.mode === "account") return;
    const controller = new AbortController();
    async function load() {
      setLoading(true); setLoadError("");
      try {
        if (panel.mode === "history") {
          const result = await read<typeof history>(await fetch(`${endpoint}?history=1&page=${page}`, { signal: controller.signal, cache: "no-store" }));
          if (!controller.signal.aborted) setHistory(result);
        } else {
          const result = await read<{ templates: DepositTemplate[] }>(await fetch(endpoint, { signal: controller.signal, cache: "no-store" }));
          if (!controller.signal.aborted) {
            setTemplates(result.templates);
            setCode(result.templates.find(item => item.code === defaultDepositCode)?.code ?? "");
          }
        }
      } catch (error) { if (!controller.signal.aborted) setLoadError(errorText(error)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [endpoint, page, panel.mode, reload]);

  const rows = panel.mode === "preview" && template ? orders.map(order => ({ order, ...prepareDepositMessage(order, courseName, template, previewTime, manual[order.id]) })) : [];
  const targets = rows.flatMap(row => row.message && !skipped.has(row.order.id) && !outcomes[row.order.id] ? [row.message] : []);
  async function post<T>(body: unknown) {
    return read<T>(await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  }
  async function submit() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      if (panel.mode === "account") {
        if (!bank.trim() || !account.trim() || !deadline) throw new Error("은행, 계좌번호, 입금 기한을 모두 입력해 주세요.");
        const deposit = { bank: bank.trim(), account: account.trim(), deadline: new Date(deadline + ":00+09:00").toISOString() };
        const result = await post<{ updatedAt: string }>({ action: "account", orderId: panel.row.id, revision: panel.row.updatedAt, ...deposit });
        saved(panel.row.id, deposit, result.updatedAt);
        toast("입금 계좌와 기한을 저장했습니다."); close();
      } else if (panel.mode === "preview") {
        let accepted = 0, duplicate = 0, unsuccessful = 0;
        for (const message of targets) {
          const result = await post<{ status: keyof typeof depositStatuses | "duplicate"; detail?: string }>({ action: "send", ...message });
          const label = result.status === "duplicate" ? "중복 발송 제외" : depositStatuses[result.status];
          setOutcomes(previous => ({ ...previous, [message.orderId]: [label, result.detail].filter(Boolean).join(" · ") }));
          if (result.status === "accepted") accepted++;
          else if (result.status === "duplicate") duplicate++;
          else unsuccessful++;
        }
        toast(`슝 접수 ${accepted.toLocaleString("ko-KR")}건 · 중복 제외 ${duplicate.toLocaleString("ko-KR")}건 · 실패 또는 확인 필요 ${unsuccessful.toLocaleString("ko-KR")}건`, { tone: unsuccessful ? "error" : "info" });
      }
    } catch (error) { toast(errorText(error), { tone: "error" }); }
    finally { setBusy(false); lock.current = false; }
  }
  return <Dialog open onOpenChange={open => { if (!open && !lock.current) close(); }}>
    <DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{titles[panel.mode]}</DialogTitle></DialogHeader>
      {loading ? <p role="status">불러오는 중…</p> : loadError ? <div role="alert">{loadError} <Button variant="outline" onClick={() => setReload(n => n + 1)}>다시 시도</Button></div> : <>
        {panel.mode === "account" && <div className="grid gap-3">
          <p>{panel.row.memberName} · {formatOrderStudentPhone(panel.row.phone)}</p>
          <label>입금은행<Input value={bank} onChange={e => setBank(e.target.value)} maxLength={50} /></label>
          <label>계좌번호<Input value={account} onChange={e => setAccount(e.target.value)} maxLength={48} placeholder="숫자 또는 하이픈" /></label>
          <label>입금 기한 (한국시간)<Input type="datetime-local" value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
        </div>}
        {panel.mode === "preview" && <>
          <label className="grid gap-1 text-sm font-medium">문자 템플릿
            <select className="min-w-0 rounded-md border bg-background p-2" disabled={busy || !templates.length} value={code} onChange={e => {
              setCode(e.target.value); setManual({}); setOutcomes({});
            }}>
              <option value="">{templates.length ? "템플릿 선택" : "등록된 템플릿이 없습니다"}</option>
              {templates.map(item => <option key={item.code} value={item.code}>{formatTemplateSelectionLabel(item.sendType, item.name)} · {item.code}</option>)}
            </select>
          </label>
          {template && <>
            <div className="space-y-1"><h3 className="text-sm font-medium">등록된 문자 본문</h3>
              <p className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-sm">{template.body || "문자보내기에서 미리보기 본문을 등록해 주세요."}</p>
            </div>
          <p className="text-sm" role="status">조회된 주문 {rows.length.toLocaleString("ko-KR")}건 · 발송 선택 {targets.length.toLocaleString("ko-KR")}건{busy && " · 발송 중…"}</p>
          {rows.map(({ order, message, error, fields }) => <div key={order.id} className="space-y-2 rounded-lg border p-3">
            <label className="flex items-center gap-2 font-medium"><input type="checkbox" disabled={!message || busy || !!outcomes[order.id]} checked={!!message && !skipped.has(order.id)} onChange={e => setSkipped(previous => {
              const next = new Set(previous); if (e.target.checked) next.delete(order.id); else next.add(order.id); return next;
            })} />{order.memberName} · {formatOrderStudentPhone(order.phone)}</label>
            {fields.length > 0 && <dl aria-label="필수 변수 연결" className="grid gap-1 text-sm">
              {fields.map(field => <div key={field.key} className="grid grid-cols-[minmax(5rem,auto)_1fr] items-center gap-2">
                <dt>{field.key}</dt><dd>{field.manual ? <Input aria-label={`${order.memberName} ${field.key}`} disabled={busy || !!outcomes[order.id]} maxLength={2000}
                  placeholder={field.source} value={manual[order.id]?.[field.key] ?? ""} onChange={e => {
                    const value = e.target.value;
                    setManual(previous => ({ ...previous, [order.id]: { ...previous[order.id], [field.key]: value } }));
                  }} /> : <><span className="text-muted-foreground">{field.source} · </span>{field.value || "미입력"}</>}</dd>
              </div>)}
            </dl>}
            {message && <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>}
            {(error || outcomes[order.id]) && <p className="text-sm font-medium">{error || outcomes[order.id]}</p>}
          </div>)}
          </>}
        </>}
        {panel.mode === "history" && <>{history.rows.length === 0 && <p>저장된 발송 내역이 없습니다.</p>}
          {history.rows.map(row => <div key={row.id} className="space-y-1 rounded-lg border p-3 text-sm">
            <p className="font-medium">{row.recipient} · {formatOrderStudentPhone(row.phone)} · {depositStatuses[row.status]}</p>
            <p className="text-muted-foreground">{koreaMinute(row.created_at).replace("T", " ")} (한국시간)</p>
            <p className="whitespace-pre-wrap break-words">{row.body}</p>{row.detail && <p>{row.detail}</p>}
          </div>)}
          <div className="flex items-center gap-2"><Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</Button>{page + 1}페이지<Button variant="outline" disabled={!history.hasMore} onClick={() => setPage(page + 1)}>다음</Button></div>
        </>}
      </>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={close}>닫기</Button>
        {panel.mode !== "history" && <Button disabled={busy || loading || !!loadError || (panel.mode === "preview" && !targets.length)} onClick={submit}>
          {busy ? "처리 중…" : panel.mode === "preview" ? `실제 보내기 (${targets.length.toLocaleString("ko-KR")}건)` : "저장"}
        </Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
