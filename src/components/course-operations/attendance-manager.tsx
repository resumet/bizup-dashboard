"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Download, ExternalLink, Eye, QrCode, RefreshCw, Save } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { attendancePath, type AttendancePageDesign, type AttendanceBook, type AttendanceData } from "@/lib/course-attendance/model";
import { SalesImageEditor } from "@/components/post-sales/image-editor";
import { AttendanceLists } from "./attendance-lists";
import { AttendanceForm } from "./attendance-form";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

async function request<T>(api: string, draft?: AttendanceBook): Promise<T> {
  const response = await fetch(api, { method: draft ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(draft ?? {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "출석부 요청에 실패했습니다.");
  return data;
}

function BookSettings({ api, book, origin, giftUrl, title }: {
  giftUrl: string; api: string; book: AttendanceBook; origin: string; title: string;
}) {
  const [saved, setSaved] = useState(book);
  const [draft, setDraft] = useState(book);
  const [busy, setBusy] = useState(false);
  const qr = useRef<HTMLCanvasElement>(null);
  const url = origin + attendancePath(book.id);
  const [stage, setStage] = useState<"entry" | "complete">("entry");
  const [preview, setPreview] = useState<"entry" | "complete" | null>(null);
  const page = draft.design[stage];
  const dirty = saved.design !== draft.design || saved.published !== draft.published;
  function updatePage(changes: Partial<AttendancePageDesign>) {
    setDraft(current => ({ ...current, design: {
      ...current.design, [stage]: { ...current.design[stage], ...changes },
    } }));
  }
  const inputClass = "mt-1 block w-full rounded-lg border bg-background px-3 py-2 font-normal";
  async function changeImage(file?: File) {
    if (!file) {
      updatePage({ imageUrl: "" });
      return true;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch(api + "/images", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.message || "이미지를 올리지 못했습니다.");
      updatePage({ imageUrl: data.url });
      toast("이미지를 올렸습니다. 출석부를 저장하면 반영됩니다.", { tone: "info" });
      return true;
    } catch (error) {
      toast(error instanceof Error ? error.message : "이미지를 올리지 못했습니다.", { tone: "error" });
      return false;
    } finally { setBusy(false); }
  }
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
  return <>
  <form className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5" onSubmit={event => { event.preventDefault(); void save(); }}>
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold">{book.round}차 출석부</h2>
      <Dialog>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" size="sm"><QrCode />QR 코드 링크</Button>
        </DialogTrigger>
        <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogTitle>{book.round}차 출석부 QR 코드</DialogTitle>
          <QRCodeCanvas value={url} level="M" size={768} marginSize={4} className="mx-auto"
            style={{ width: "100%", maxWidth: 360, height: "auto" }} />
          <a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-center text-blue-700 underline">{url}</a>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" onClick={copy}><Copy />주소 복사</Button>
            <Button type="button" onClick={downloadQr}><Download />QR 다운로드</Button>
          </div>
        </DialogContent>
      </Dialog>
      <span className="ml-auto" />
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
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {(["entry", "complete"] as const).map(key =>
            <Button key={key} type="button" variant={stage === key ? "outline" : "ghost"}
              aria-pressed={stage === key} onClick={() => setStage(key)}>
              {key === "entry" ? "출석체크 페이지" : "출석완료 페이지"}
            </Button>)}
        </div>
        <label className="flex items-center gap-3">배경색
          <input type="color" className="h-9 w-16 cursor-pointer rounded border" value={page.background}
            onChange={e => updatePage({ background: e.target.value })} />
          <span className="font-mono text-muted-foreground">{page.background}</span>
        </label>
        <label className="block">제목
          <input className={inputClass} maxLength={150} value={page.title} placeholder="강의명 자동 표시"
            onChange={e => updatePage({ title: e.target.value })} />
        </label>
      </fieldset>
    </div>
    <fieldset disabled={busy} className="space-y-3 text-sm font-medium">
      <label className="block">내용
        <textarea className={inputClass} rows={4} maxLength={5000} value={page.content}
          onChange={e => updatePage({ content: e.target.value })} />
      </label>
      <SalesImageEditor key={stage} label="선물 이미지" url={page.imageUrl || ""} busy={busy}
        onSave={changeImage} onDelete={() => changeImage()} />
      <label className="block">선물 목록
        <textarea className={inputClass} rows={3} maxLength={3000} value={page.gifts} placeholder="선물을 한 줄에 하나씩 입력하세요."
          onChange={e => updatePage({ gifts: e.target.value })} />
      </label>
      {stage === "complete" && !giftUrl && <p className="text-sm text-amber-800">
        강의 상세의 무료선물 폴더 또는 특강참여 선물받기 주소를 등록하면 선물 받기 버튼이 표시됩니다.
      </p>}
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={() => setPreview("entry")}><Eye />출석체크 미리보기</Button>
      <Button type="button" variant="outline" onClick={() => setPreview("complete")}><Eye />출석완료 미리보기</Button>
    </div>
    <div className="flex items-center justify-between gap-2 border-t pt-4">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4" disabled={busy} checked={draft.published}
          onChange={e => setDraft({ ...draft, published: e.target.checked })} />출석부 공개
      </label>
      <Button disabled={!dirty || busy}><Save />{busy ? "저장 중…" : "저장"}</Button>
    </div>
  </form>
  <Dialog open={preview !== null} onOpenChange={open => { if (!open) setPreview(null); }}>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)] overflow-hidden p-0 sm:max-w-xl">
      <DialogTitle className="px-5 pt-5">{book.round}차 {preview === "entry" ? "출석체크" : "출석완료"} 미리보기</DialogTitle>
      <div className="overflow-y-auto">
        {preview && <AttendanceForm key={preview} book={{ title, round: book.round, entry: draft.design.entry }}
          preview={{ complete: preview === "complete" ? draft.design.complete : null, giftUrl, origin }} />}
      </div>
    </DialogContent>
  </Dialog>
  </>;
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
    {data && <div className="grid gap-4 xl:grid-cols-2">
      {data.books.map(book => <BookSettings key={book.id} book={book} api={api} origin={data.origin} giftUrl={data.giftUrl} title={data.title} />)}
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
