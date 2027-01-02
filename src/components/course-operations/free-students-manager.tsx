"use client";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { FreeStudentsRosterDialog } from "./free-students-roster-dialog";
import { FreeStudentsSummary } from "./free-students-summary";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isFieldMcnApplicant } from "@/lib/free-students/field-mcn";
import { Loader2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { applicantColumns, applicantValue, filterApplicants, type FreeStudentsSnapshot } from "@/lib/free-students/model";
import { ToastNotice } from "@/components/ui/toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const pageSize = 100;
const pair = (row: FreeStudentsSnapshot["rows"][number]) => (String(row.inflowPath ?? "").trim() || "유입정보 없음")+" · "+(String(row.mediaChannel ?? "").trim() || "미기재");

export function FreeStudentsManager({ courseId, liveDay, landingPageLink, initialSnapshot, initialApplicantIndex = null, staleSelection = false }: {
  courseId: string; liveDay: string | null; landingPageLink: string; initialSnapshot: FreeStudentsSnapshot | null;
  initialApplicantIndex?: number | null; staleSelection?: boolean;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(Math.floor((initialApplicantIndex ?? 0) / pageSize));
  const [selectedIndex, setSelectedIndex] = useState(initialApplicantIndex);
  const [stale, setStale] = useState(staleSelection);
  const selectedRow = useRef<HTMLTableRowElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [clearOpen, setClearOpen] = useState(false);
  const router = useRouter();
  const [channel, setChannel] = useState("");
  const all = useMemo(()=>snapshot?.rows ?? [],[snapshot]);
  const channels = useMemo(()=>{
    const counts = new Map<string,number>();
    for (const row of all) counts.set(pair(row),(counts.get(pair(row)) ?? 0)+1);
    return [...counts].sort((a,b)=>b[1]-a[1]);
  },[all]);
  const selected = channels.some(([key])=>key===channel) ? channel : "";
  const displayed = useMemo(()=>selected ? all.filter(row=>pair(row)===selected) : all,[all,selected]);
  const rows = useMemo(()=>filterApplicants(displayed,query),[displayed,query]);
  const currentLandingPageLink = landingPageLink.trim();
  useEffect(() => {
    if (selectedIndex === null) return;
    selectedRow.current?.scrollIntoView({ block: "center" });
    selectedRow.current?.focus({ preventScroll: true });
  }, [selectedIndex]);
  function changePage(nextPage: number) {
    setPage(nextPage);
    if (selectedIndex === null && !stale) return;
    setSelectedIndex(null);
    setStale(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("applicant");
    url.searchParams.delete("revision");
    window.history.replaceState(null, "", url);
  }
  async function importStudents() {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/course-operations/${courseId}/free-students`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "명단을 가져오지 못했습니다.");
      setSnapshot(data); changePage(0); setNotice(`${data.rows.length.toLocaleString("ko-KR")}명의 명단을 저장했습니다.`);
      router.refresh();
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
      setSnapshot(null); changePage(0); setClearOpen(false); setNotice("기존 무료수강생 명단을 삭제했습니다.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "명단을 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="w-full space-y-2 sm:max-w-sm"><Label htmlFor="free-student-search">명단 검색</Label><Input id="free-student-search" placeholder="이름, 연락처, 유입경로 등 모든 항목 검색" value={query} onChange={event => { setQuery(event.target.value); changePage(0); }} /></div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <CourseHeaderActions courseId={courseId} />
        <Button variant="outline" asChild><Link href={`/services/course-operations/${courseId}/webinar-messages`}>웨비나 문자/알림톡</Link></Button>
        {snapshot?.rows.some(isFieldMcnApplicant) && <Button variant="outline" asChild><Link href={`/services/course-operations/${courseId}/free-students/field-mcn`}>현장속으로</Link></Button>}
        <FreeStudentsRosterDialog key={courseId} courseId={courseId} disabled={busy} />
        <Button disabled={busy || (!currentLandingPageLink && !snapshot)} onClick={() => currentLandingPageLink ? void importStudents() : setClearOpen(true)}>{busy ? <Loader2 className="animate-spin" /> : <Download />}{busy ? "처리 중" : "명단 업데이트"}</Button>
      </div>
    </div>
    {!currentLandingPageLink && !snapshot ? <p className="text-sm text-muted-foreground">강의 상세에서 무료 랜딩페이지 링크를 저장해 주세요.</p> : null}
    {!currentLandingPageLink && snapshot ? <p role="status" className="text-sm text-amber-700">현재 강의 랜딩 링크가 비어 있습니다. 명단 업데이트 시 가져온 명단이 삭제됩니다.</p> : null}
    {currentLandingPageLink && snapshot && snapshot.source_url !== currentLandingPageLink ? <p role="status" className="text-sm text-amber-700">저장된 명단과 현재 강의 링크가 다릅니다. 명단 업데이트를 눌러 갱신해 주세요.</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <ToastNotice message={notice} onDismiss={() => setNotice("")} />
    <AlertDialog open={clearOpen} onOpenChange={(open) => { if (!busy) setClearOpen(open); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>기존 무료수강생 명단을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>현재 랜딩 링크가 비어 있어 새 명단을 가져올 수 없습니다. 저장된 {snapshot?.rows.length.toLocaleString("ko-KR")}명의 무료수강생 명단이 삭제되며 복구할 수 없습니다.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>취소</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={busy} onClick={(event) => { event.preventDefault(); void clearStudents(); }}>명단 삭제</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="신청 사이트">
      <select aria-label="UTM 유입경로 및 매체" className="max-w-full rounded-md border bg-background px-3 py-2 text-sm" value={selected}
        onChange={event=>{setChannel(event.target.value); changePage(0);}}>
        <option value="">전체 {all.length.toLocaleString("ko-KR")}명</option>
        {channels.map(([key,count])=><option key={key} value={key}>{key} ({count.toLocaleString("ko-KR")}명)</option>)}
      </select>
    </div>
    <FreeStudentsSummary rows={rows} liveDay={liveDay} />
    {stale ? <p role="status" className="text-sm text-muted-foreground">이 검색 결과의 행을 찾을 수 없습니다. 현재 명단에서 다시 검색해 주세요.</p> : null}
    <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground"><span>전체 {all.length.toLocaleString("ko-KR")}명 · 필터 결과 {rows.length.toLocaleString("ko-KR")}명</span>{snapshot ? <span>최근 가져오기 {applicantValue("appliedAt", snapshot.updated_at)}</span> : null}</div>
    <div className="rounded-lg border"><Table><TableHeader><TableRow>{applicantColumns.map(([key, label]) => <TableHead key={key}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.slice(page * pageSize, (page + 1) * pageSize).map((row, index) => {
        const selected = page * pageSize + index === selectedIndex;
        return <TableRow key={`${page}-${index}`} ref={selected ? selectedRow : undefined} tabIndex={selected ? -1 : undefined}
          aria-current={selected || undefined} className={selected ? "bg-sky-100 outline-2 outline-sky-600 hover:bg-sky-100" : undefined}>
          {applicantColumns.map(([key]) => <TableCell key={key} className={key === "title" || key === "firstInflowFreeCourseTitle" ? "min-w-64 max-w-96 whitespace-normal break-words" : "whitespace-nowrap"}>{applicantValue(key, row[key])}</TableCell>)}
        </TableRow>;
      })}
        {!rows.length ? <TableRow><TableCell colSpan={applicantColumns.length} className="h-28 text-center text-muted-foreground">{query ? "검색 결과가 없습니다." : snapshot ? "신청자가 없습니다." : "명단 업데이트를 눌러 무료수강생을 불러와 주세요."}</TableCell></TableRow> : null}
      </TableBody></Table></div>
    {rows.length > pageSize ? <div className="flex items-center justify-end gap-3"><Button variant="outline" disabled={page === 0} onClick={() => changePage(page - 1)}>이전</Button><span>{(page + 1).toLocaleString("ko-KR")} / {Math.ceil(rows.length / pageSize).toLocaleString("ko-KR")}</span><Button variant="outline" disabled={(page + 1) * pageSize >= rows.length} onClick={() => changePage(page + 1)}>다음</Button></div> : null}
  </section>;
}
