"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { defaultDepositBody, depositStatuses, depositTemplateSchema, koreaMinute, prepareDepositMessage,
  type DepositAccount, type DepositHistory, type DepositTemplate } from "@/lib/course-orders/deposit-reminder";
import { formatOrderStudentPhone } from "@/lib/course-orders/student-roster";
import type { SavedCourseOrder } from "@/lib/course-orders/types";

export type DepositPanel = { mode: "account"; row: SavedCourseOrder } | { mode: "preview" | "history" | "template" };
const titles = { account: "입금 계좌와 기한", preview: "입금대기자 문자보내기", history: "입금 안내 문자 발송내역", template: "슝 입금 안내 문자 템플릿" };
async function read<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? "요청을 처리하지 못했습니다.");
  return data;
}
const errorText = (error: unknown) => error instanceof Error ? error.message : "요청을 처리하지 못했습니다.";

export function DepositMessageDialog({ panel, courseId, courseName, orders, close, configure, saved }: {
  panel: DepositPanel; courseId: string; courseName: string; orders: SavedCourseOrder[]; close: () => void; configure: () => void;
  saved: (id: string, deposit: DepositAccount, updatedAt: string) => void;
}) {
  const initial = panel.mode === "account" ? panel.row.deposit : undefined;
  const [bank, setBank] = useState(initial?.bank ?? "");
  const [account, setAccount] = useState(initial?.account ?? "");
  const [deadline, setDeadline] = useState(initial?.deadline ? koreaMinute(initial.deadline) : "");
  const [template, setTemplate] = useState<DepositTemplate>({ code: "", sendType: "lms", body: defaultDepositBody });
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
          const result = await read<{ template: DepositTemplate | null }>(await fetch(endpoint, { signal: controller.signal, cache: "no-store" }));
          if (!controller.signal.aborted && result.template) setTemplate(result.template);
        }
      } catch (error) { if (!controller.signal.aborted) setLoadError(errorText(error)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [endpoint, page, panel.mode, reload]);

  const rows = panel.mode === "preview" && template.code ? orders.map(order => ({ order, ...prepareDepositMessage(order, courseName, template) })) : [];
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
      } else if (panel.mode === "template") {
        const valid = depositTemplateSchema.safeParse(template);
        if (!valid.success) throw new Error(valid.error.issues[0].message);
        await post({ action: "template", template: valid.data });
        toast("입금 안내 문자 템플릿을 저장했습니다."); close();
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
        toast(`슝 접수 ${accepted}건 · 중복 제외 ${duplicate}건 · 실패 또는 확인 필요 ${unsuccessful}건`, { tone: unsuccessful ? "error" : "info" });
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
        {panel.mode === "template" && <div className="grid gap-3">
          <p className="text-sm">워크스페이스에서 사용할 슝 템플릿의 코드와 등록된 본문을 그대로 입력해 주세요.</p>
          <label>슝 템플릿 코드<Input value={template.code} onChange={e => setTemplate({ ...template, code: e.target.value })} /></label>
          <label>발송 유형<select className="ml-2 rounded border p-2" value={template.sendType} onChange={e => setTemplate({ ...template, sendType: e.target.value as "sms" | "lms" })}><option value="lms">장문 문자 (LMS)</option><option value="sms">단문 문자 (SMS)</option></select></label>
          <label>등록된 문자 본문<Textarea rows={5} value={template.body} onChange={e => setTemplate({ ...template, body: e.target.value })} /></label>
          <p className="text-sm text-muted-foreground">필수 변수 #{'{입금은행}'}, #{'{계좌번호}'}, #{'{입금기한}'} · 선택 변수 #{'{고객명}'}, #{'{강좌명}'}</p>
        </div>}
        {panel.mode === "preview" && (!template.code ? <div className="space-y-3"><p>먼저 슝에 등록한 입금 안내 템플릿을 연결해 주세요.</p><Button variant="outline" onClick={configure}>문자 템플릿 설정</Button></div> : <>
          <p className="text-sm" role="status">조회된 주문 {rows.length}건 · 발송 선택 {targets.length}건{busy && " · 발송 중…"}</p>
          {rows.map(({ order, message, error }) => <div key={order.id} className="space-y-2 rounded-lg border p-3">
            <label className="flex items-center gap-2 font-medium"><input type="checkbox" disabled={!message || busy || !!outcomes[order.id]} checked={!!message && !skipped.has(order.id)} onChange={e => setSkipped(previous => {
              const next = new Set(previous); if (e.target.checked) next.delete(order.id); else next.add(order.id); return next;
            })} />{order.memberName} · {formatOrderStudentPhone(order.phone)}</label>
            {message && <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>}
            {(error || outcomes[order.id]) && <p className="text-sm font-medium">{error || outcomes[order.id]}</p>}
          </div>)}
        </>)}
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
          {busy ? "처리 중…" : panel.mode === "preview" ? `실제 보내기 (${targets.length}건)` : "저장"}
        </Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
