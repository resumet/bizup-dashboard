"use client";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { useMemo, useState } from "react";
import { Loader2, Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { applicantColumns, applicantValue, filterApplicants, type FreeStudentsSnapshot } from "@/lib/free-students/model";
import { toast, ToastNotice } from "@/components/ui/toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export function FreeStudentsManager({ courseId, landingPageLink, initialSnapshot }: { courseId: string; landingPageLink: string; initialSnapshot: FreeStudentsSnapshot | null }) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<"phone-sales" | "unpaid" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [clearOpen, setClearOpen] = useState(false);
  const rows = useMemo(() => filterApplicants(snapshot?.rows ?? [], query), [snapshot, query]);
  const currentLandingPageLink = landingPageLink.trim();
  async function importStudents() {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/course-operations/${courseId}/free-students`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "명단을 가져오지 못했습니다.");
      setSnapshot(data); setPage(0); setNotice(`${data.rows.length.toLocaleString("ko-KR")}명의 명단을 저장했습니다.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "명단을 가져오지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function clearStudents() {
    if (!snapshot || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/course-operations/${courseId}/free-students`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedUpdatedAt: snapshot.updated_at }) });
      const data = await response.json() as { message?: string; deleted?: boolean };
      if (!response.ok) throw new Error(data.message || "명단을 삭제하지 못했습니다.");
      setSnapshot(null); setPage(0); setClearOpen(false); setNotice("기존 무료수강생 명단을 삭제했습니다.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "명단을 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function downloadList(kind: "phone-sales" | "unpaid") {
    if (busy || exporting) return;
    setExporting(kind);
    const unpaid = kind === "unpaid";
    try {
      const response = await fetch(`/api/course-operations/${courseId}/free-students/${kind}`, {
        cache: "no-store",
        ...(unpaid && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }) }),
      });
      if (!response.ok) throw new Error((await response.json()).message || "명단을 다운로드하지 못했습니다.");
      const encodedFilename = response.headers.get("Content-Disposition")?.match(/filename\*=UTF-8''([^;]+)/iu)?.[1];
      const filename = encodedFilename ? decodeURIComponent(encodedFilename) : unpaid ? "미결제자명단.xlsx" : "무료수강생명단.csv";
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`${Number(response.headers.get("X-Contact-Count")).toLocaleString("ko-KR")}명의 ${unpaid ? "미결제자" : "전화세일즈"} 명단을 다운로드했습니다.`);
    } catch (reason) { toast(reason instanceof Error ? reason.message : "명단을 다운로드하지 못했습니다.", { tone: "error" }); }
    finally { setExporting(null); }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="w-full space-y-2 sm:max-w-sm"><Label htmlFor="free-student-search">명단 검색</Label><Input id="free-student-search" placeholder="이름, 연락처, 유입경로 등 모든 항목 검색" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <CourseHeaderActions courseId={courseId} />
        <Button variant="outline" disabled={busy || !!exporting} onClick={() => downloadList("phone-sales")}>{exporting === "phone-sales" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}전화세일즈 목록 만들기</Button>
        <Button variant="outline" disabled={busy || !!exporting || !rows.length} onClick={() => downloadList("unpaid")}>{exporting === "unpaid" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}미결제자 목록 만들기</Button>
        <Button disabled={busy || !!exporting || (!currentLandingPageLink && !snapshot)} onClick={() => currentLandingPageLink ? void importStudents() : setClearOpen(true)}>{busy ? <Loader2 className="animate-spin" /> : <Download />}{busy ? "처리 중" : "명단 업데이트"}</Button>
      </div>
    </div>
    {!currentLandingPageLink && !snapshot ? <p className="text-sm text-muted-foreground">강의 상세에서 무료 랜딩페이지 링크를 저장해 주세요.</p> : null}
    {!currentLandingPageLink && snapshot ? <p role="status" className="text-sm text-amber-700">현재 강의 랜딩 링크가 비어 있습니다. 명단 업데이트를 누르면 기존 무료수강생 명단을 모두 삭제합니다.</p> : null}
    {currentLandingPageLink && snapshot && snapshot.source_url !== currentLandingPageLink ? <p role="status" className="text-sm text-amber-700">저장된 명단과 현재 강의 링크가 다릅니다. 명단 업데이트를 눌러 갱신해 주세요.</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <ToastNotice message={notice} onDismiss={() => setNotice("")} />
    <AlertDialog open={clearOpen} onOpenChange={(open) => { if (!busy) setClearOpen(open); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>기존 무료수강생 명단을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>현재 랜딩 링크가 비어 있어 새 명단을 가져올 수 없습니다. 저장된 {snapshot?.rows.length.toLocaleString("ko-KR")}명의 무료수강생 명단이 삭제되며 복구할 수 없습니다.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>취소</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={busy} onClick={(event) => { event.preventDefault(); void clearStudents(); }}>명단 삭제</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground"><span>전체 {(snapshot?.rows.length ?? 0).toLocaleString("ko-KR")}명 · 검색 {rows.length.toLocaleString("ko-KR")}명</span>{snapshot ? <span>최근 가져오기 {applicantValue("appliedAt", snapshot.updated_at)}</span> : null}</div>
    <div className="rounded-lg border"><Table><TableHeader><TableRow>{applicantColumns.map(([key, label]) => <TableHead key={key}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.slice(page * 100, (page + 1) * 100).map((row, index) => <TableRow key={`${page}-${index}`}>{applicantColumns.map(([key]) => <TableCell key={key} className={key === "title" || key === "firstInflowFreeCourseTitle" ? "min-w-64 max-w-96 whitespace-normal break-words" : "whitespace-nowrap"}>{applicantValue(key, row[key])}</TableCell>)}</TableRow>)}
        {!rows.length ? <TableRow><TableCell colSpan={applicantColumns.length} className="h-28 text-center text-muted-foreground">{query ? "검색 결과가 없습니다." : snapshot ? "신청자가 없습니다." : "명단 업데이트를 눌러 무료수강생을 불러와 주세요."}</TableCell></TableRow> : null}
      </TableBody></Table></div>
    {rows.length > 100 ? <div className="flex items-center justify-end gap-3"><Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</Button><span>{page + 1} / {Math.ceil(rows.length / 100)}</span><Button variant="outline" disabled={(page + 1) * 100 >= rows.length} onClick={() => setPage(page + 1)}>다음</Button></div> : null}
  </section>;
}
