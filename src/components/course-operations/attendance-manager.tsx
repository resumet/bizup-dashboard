"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Download, ExternalLink, RefreshCw, Save } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { attendancePath, type AttendanceBook, type AttendanceData } from "@/lib/course-attendance/model";
import { AttendanceLists } from "./attendance-lists";

async function request<T>(api: string, draft?: AttendanceBook): Promise<T> {
  const response = await fetch(api, { method: draft ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(draft ?? {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "출석부 요청에 실패했습니다.");
  return data;
}

function BookSettings({ api, book, origin }: { api: string; book: AttendanceBook; origin: string }) {
  const [saved, setSaved] = useState(book);
  const [draft, setDraft] = useState(book);
  const [busy, setBusy] = useState(false);
  const qr = useRef<HTMLCanvasElement>(null);
  const url = origin + attendancePath(book.id);
  const dirty = saved.code !== draft.code || saved.notice !== draft.notice || saved.published !== draft.published;
  async function save() {
    setBusy(true);
    try {
      const updated = await request<AttendanceBook>(api, draft);
      setSaved(updated);
      setDraft(updated);
      toast(book.round + "차 출석부를 저장했습니다.");
    } catch (error) { toast(error instanceof Error ? error.message : "저장하지 못했습니다.", { tone: "error" }); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); toast("출석 링크를 복사했습니다."); }
    catch { toast("링크를 선택해 직접 복사해 주세요.", { tone: "error" }); }
  }
  function downloadQr() {
    if (!qr.current) return;
    const link = document.createElement("a");
    link.href = qr.current.toDataURL("image/png");
    link.download = book.round + "차-출석부-" + book.id.slice(0, 8) + ".png";
    link.click();
  }
  return <form className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5" onSubmit={event => { event.preventDefault(); void save(); }}>
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{book.round}차 출석부</h2>
      {saved.published ? <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm text-blue-700">
        공개 화면 열기 <ExternalLink size={15} /></a> : <span className="text-sm text-muted-foreground">비공개</span>}
    </div>
    <div className="flex items-center gap-2">
      <input readOnly aria-label={book.round + "차 출석 링크"} className="h-9 min-w-0 flex-1 rounded-lg border bg-muted/40 px-3 text-sm" value={url} onFocus={e => e.target.select()} />
      <Button type="button" size="sm" variant="outline" onClick={copy}><Copy />주소 복사</Button>
    </div>
    <div className="grid items-center gap-4 sm:grid-cols-[144px_minmax(0,1fr)]">
      <div className="flex flex-col items-center gap-2">
        <QRCodeCanvas ref={qr} value={url} level="M" size={512} marginSize={4} style={{ width: 144, height: 144 }}
          title={book.round + "차 출석부 QR 코드"} />
        <Button type="button" variant="outline" size="sm" onClick={downloadQr}><Download />QR 다운로드</Button>
      </div>
      <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm font-medium">
        <label className="block">출석코드
          <input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required placeholder="숫자 6자리"
            className="mt-1.5 block h-10 w-full rounded-lg border px-3 text-lg font-semibold tracking-widest"
            value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value.replace(/[^0-9]/g, "") })} />
        </label>
        <label className="block">안내 문구
          <textarea className="mt-1.5 block min-h-24 w-full rounded-lg border p-3 font-normal" maxLength={1000}
            placeholder="출석 화면에 표시할 문구를 입력하세요." value={draft.notice}
            onChange={e => setDraft({ ...draft, notice: e.target.value })} />
        </label>
      </fieldset>
    </div>
    <div className="flex items-center justify-between gap-2 border-t pt-4">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4" disabled={busy} checked={draft.published}
          onChange={e => setDraft({ ...draft, published: e.target.checked })} />출석부 공개
      </label>
      <Button disabled={!dirty || busy || draft.code.length !== 6}><Save />{busy ? "저장 중…" : "저장"}</Button>
    </div>
  </form>;
}

export function AttendanceManager({ courseId }: { courseId: string }) {
  const api = "/api/course-operations/" + courseId + "/attendance";
  const [data, setData] = useState<AttendanceData>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let ignore = false;
    request<AttendanceData>(api).then(result => {
      if (!ignore) setData(result);
    }).catch(reason => {
      if (!ignore) setError(reason instanceof Error ? reason.message : "출석부 조회에 실패했습니다.");
    }).finally(() => { if (!ignore) setPending(false); });
    return () => { ignore = true; };
  }, [api, revision]);
  function refresh() { setPending(true); setError(""); setRevision(n => n + 1); }
  return <>
    {data && !data.ready && <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      카카오 로그인 설정이 필요합니다. 공개해도 설정 전에는 출석을 받을 수 없습니다.
      대시보드 서버의 ATTENDANCE_KAKAO_REST_KEY와 카카오 앱의 리다이렉트 URI({data.origin}/api/kakao/callback)를 확인해 주세요.
    </div>}
    {data && <div className="grid gap-4 xl:grid-cols-2">
      {data.books.map(book => <BookSettings key={book.id} book={book} api={api} origin={data.origin} />)}
    </div>}
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">출석자 명단</h2>
      <Button variant="outline" size="sm" disabled={pending} onClick={refresh}>
        <RefreshCw className={pending ? "animate-spin" : ""} />{pending ? "조회 중…" : "명단 새로고침"}
      </Button>
    </div>
    {(error || data?.reportError) && <p role="alert" className="text-sm text-destructive">{error || data?.reportError}</p>}
    {data?.report && <AttendanceLists courseId={courseId} title={data.title} report={data.report} unavailable={!!data.reportError} />}
  </>;
}
