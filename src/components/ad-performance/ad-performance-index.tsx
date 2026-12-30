"use client";

import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import Link from "next/link";
import { chatAudienceAlert } from "@/lib/ad-performance/chat-alert";
import { AD_CREATIVE_FOLDER } from "@/lib/admin/common-links";
import { ChatAudienceNotice } from "./chat-audience-notice";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, BookOpenCheck, ChevronDown, Copy, ExternalLink, FolderOpen, Loader2, MoreHorizontal, Plus, Save, Trash2 } from "lucide-react";

import { BackLink } from "@/components/layout/back-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToastNotice } from "@/components/ui/toast";
import { formatWebinarDate, getWebinarDayDifference } from "@/lib/course-operations/webinar-proximity";
import type { AdPerformanceDashboardSummary, AdPerformanceIndexData } from "@/lib/ad-performance/types";
import { courseMediaColumns } from "./creative-columns";
import { OngoingUpdateButton } from "./ongoing-update-button";
import { toKoreaDate } from "@/lib/course-operations/schedule";

const number = new Intl.NumberFormat("ko-KR");
const won = new Intl.NumberFormat("ko-KR", { style: "currency", currency: "KRW", maximumFractionDigits: 0 });

function formatDday(webinarDate: string | undefined) {
  const days = getWebinarDayDifference(webinarDate ?? "", toKoreaDate(new Date().toISOString()));
  if (days === null) return "";
  if (days > 0) return `D-${days}`;
  if (days === 0) return "D-Day";
  return `D+${Math.abs(days)}`;
}

function DashboardRow({ dashboard, busy, onDelete }: {
  dashboard: AdPerformanceDashboardSummary;
  busy: boolean;
  onDelete: () => void;
}) {
  const courseName = dashboard.course?.name ?? "강의 미설정";
  const webinarAt = dashboard.course?.freeWebinarAt;
  const media = { ...dashboard.mediaTotals, landing: dashboard.mediaLandingLeads };
  const landingLeadCost = dashboard.paidLandingLeads > 0 ? dashboard.spend / dashboard.paidLandingLeads : null;
  return <TableRow>
    <TableCell className="min-w-52 max-w-80 whitespace-normal">
      <Link className="font-medium text-primary underline-offset-4 hover:underline focus-visible:underline" href={`/services/ad-performance/${dashboard.id}`}>{courseName}</Link>
      <ChatAudienceNotice message={chatAudienceAlert(dashboard.adLeads, dashboard.chatRoomMembers)} />
      <div className="mt-1 text-xs text-muted-foreground tabular-nums">
        {[dashboard.course?.instructorName || "강사 미정", webinarAt ? formatWebinarDate(webinarAt) : "웨비나 미정", formatDday(webinarAt)].filter(Boolean).join(" · ")}
      </div>
    </TableCell>
    <TableCell className="tabular-nums">
      {dashboard.startDate}
      <div className="mt-1 text-xs text-muted-foreground">기록 {number.format(dashboard.metricCount)}일</div>
    </TableCell>
    <TableCell className="tabular-nums">{won.format(dashboard.spend)}</TableCell>
    <TableCell className="tabular-nums">{number.format(dashboard.paidLandingLeads + dashboard.organicLandingLeads)}건</TableCell>
    <TableCell className="tabular-nums">{dashboard.chatRoomMembers === null ? "-" : `${number.format(dashboard.chatRoomMembers)}명`}</TableCell>
    <TableCell className="tabular-nums">{landingLeadCost === null ? "-" : won.format(Math.round(landingLeadCost))}</TableCell>
    {courseMediaColumns.map(([key, , format]) => {
      const value = media[key];
      return <TableCell key={key} className="text-right tabular-nums">{value === undefined ? "—" : format.format(value)}</TableCell>;
    })}
    <TableCell><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" size="icon-sm" variant="ghost" disabled={busy} aria-label={`${courseName} 메뉴`}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem variant="destructive" disabled={busy} onSelect={onDelete}><Trash2 />삭제</DropdownMenuItem></DropdownMenuContent></DropdownMenu></TableCell>
  </TableRow>;
}

export function AdPerformanceIndex({ initialData, returnCourseId }: { initialData: AdPerformanceIndexData; returnCourseId?: string }) {
  const router = useRouter();
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [completed, setCompleted] = useState<AdPerformanceDashboardSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [completedError, setCompletedError] = useState("");
  async function loadCompleted() {
    if (loading) return;
    setLoading(true);
    setCompletedError("");
    try {
      const response = await fetch("/api/ad-performance/completed");
      const result = await response.json() as { dashboards?: AdPerformanceDashboardSummary[]; message?: string };
      if (!response.ok || !result.dashboards) throw new Error(result.message || "종료된 강의를 불러오지 못했습니다.");
      setCompleted(result.dashboards);
    } catch (caught) {
      setCompletedError(caught instanceof Error ? caught.message : "종료된 강의를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }
  const dashboards = initialData.dashboards.filter(item => !deletedIds.includes(item.id));
  const groups = [
    { title: "강의 목록", items: dashboards.filter(item => item.course?.status !== "completed" && item.course?.status !== "preparing") },
    { title: "준비중 강의", items: dashboards.filter(item => item.course?.status === "preparing") },
    { title: "종료된 강의", archived: true, items: (completed ?? []).filter(item => !deletedIds.includes(item.id)) },
  ];
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState(initialData.loadError ?? "");
  const creativeSource = initialData.creativeSource;
  const [sourceSettingsOpen, setSourceSettingsOpen] = useState(false);
  const [sourceUrl, setSourceUrl] = useState(initialData.creativeSource.url);
  const [sourceSaving, setSourceSaving] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const [notice, setNotice] = useState("");

  function openSourceSettings() {
    setSourceUrl(creativeSource.url);
    setSourceError("");
    setSourceSettingsOpen(true);
  }

  async function saveCreativeSource() {
    if (sourceSaving) return;
    setSourceSaving(true);
    setSourceError("");
    try {
      const response = await fetch("/api/ad-creative", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: sourceUrl, webinarName: creativeSource.webinarName, expectedUpdatedAt: creativeSource.updatedAt }),
      });
      const result = await response.json() as { url?: string; updatedAt?: string; webinarName?: string; rows?: unknown[]; message?: string };
      if (!response.ok || !result.url || !result.updatedAt || result.webinarName === undefined) throw new Error(result.message || "원본 데이터를 저장하지 못했습니다.");
      setSourceSettingsOpen(false);
      setNotice(`${(result.rows?.length ?? 0).toLocaleString("ko-KR")}건의 소재성과 데이터를 불러왔습니다.`);
      router.refresh();
    } catch (caught) {
      setSourceError(caught instanceof Error ? caught.message : "원본 데이터를 저장하지 못했습니다.");
    } finally {
      setSourceSaving(false);
    }
  }

  function openSourceInNewWindow() {
    try {
      const url = new URL(sourceUrl.trim());
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("INVALID_URL");
      window.open(url.href, "_blank", "noopener,noreferrer");
    } catch {
      setSourceError("유효한 Google Sheets 주소를 입력해 주세요.");
    }
  }

  async function copySourceUrl() {
    if (!sourceUrl.trim()) return;
    try {
      await navigator.clipboard.writeText(sourceUrl.trim());
      setNotice("Google Sheets 주소를 복사했습니다.");
    } catch {
      setSourceError("주소를 복사하지 못했습니다. 직접 선택해 복사해 주세요.");
    }
  }

  async function createDashboard() {
    setCreating(true);
    setError("");
    try {
      const response = await fetch("/api/ad-performance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const result = await response.json() as { id?: string; message?: string };
      if (!response.ok || !result.id) throw new Error(result.message || "광고성과 대시보드를 만들지 못했습니다.");
      router.push(`/services/ad-performance/${result.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "광고성과 대시보드를 만들지 못했습니다.");
      setCreating(false);
    }
  }

  async function deleteDashboard(dashboard: AdPerformanceDashboardSummary) {
    if (!window.confirm(`${dashboard.course?.name ?? "강의 미설정"} 광고성과 대시보드와 날짜별 기록을 모두 삭제할까요?`)) return;
    setDeletingId(dashboard.id);
    setError("");
    try {
      const response = await fetch(`/api/ad-performance/${dashboard.id}`, { method: "DELETE" });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "광고성과 대시보드를 삭제하지 못했습니다.");
      setDeletedIds((current) => [...current, dashboard.id]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "광고성과 대시보드를 삭제하지 못했습니다.");
    } finally {
      setDeletingId("");
    }
  }

  return <main className="min-h-screen">
    <div className="mx-auto max-w-[1900px] px-5 py-8 lg:px-8">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-sm" asChild><BackLink href="/work"><ArrowLeft />뒤로가기</BackLink></Button>
        <h1 className="text-3xl font-semibold tracking-tight">내부광고 성과기록</h1>
      </div>
      {error ? <Alert variant="destructive" className="mt-6"><AlertTriangle /><AlertTitle>확인이 필요합니다</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      <ToastNotice message={notice} onDismiss={() => setNotice("")} />

      <div className="mt-6 flex flex-wrap justify-end gap-2">
        {returnCourseId && <CourseHeaderActions courseId={returnCourseId} />}
        <OngoingUpdateButton disabled={Boolean(initialData.loadError)} />
        <Button className="min-h-10 bg-violet-600 text-white hover:bg-violet-700" asChild>
          <a href={AD_CREATIVE_FOLDER.url} target="_blank" rel="noopener noreferrer"><FolderOpen />{AD_CREATIVE_FOLDER.label}<ExternalLink /></a>
        </Button>
        <Button className="min-h-10" disabled={creating || Boolean(initialData.loadError)} onClick={() => void createDashboard()}>{creating ? <Loader2 className="animate-spin" /> : <Plus />}대시보드 만들기</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button className="min-h-10" variant="outline"><MoreHorizontal />더보기</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-max min-w-56 p-1.5 [&>[role=menuitem]]:min-h-12 [&>[role=menuitem]]:px-4 [&>[role=menuitem]]:text-base [&>[role=menuitem]]:whitespace-nowrap">
            <DropdownMenuItem asChild><Link href="/services/ad-performance/creative/all">소재성과 전체보기</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link href="/services/ad-performance/bulk">일괄 보기</Link></DropdownMenuItem>
            <DropdownMenuItem onSelect={openSourceSettings}>원본 데이터 설정</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-8 space-y-8">
        {groups.filter(group => group.archived || group.items.length > 0).map(({ title, items, archived }) => (
          <section key={title} aria-label={title} className="space-y-3">
            <h2 className="text-xl font-semibold">
              {archived ? <button type="button" aria-expanded={expanded} className="flex w-full cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 hover:bg-muted/50"
                onClick={() => {
                  setExpanded(!expanded);
                  if (!expanded && !completed) void loadCompleted();
                }}>
                {title}
                {completed && <span className="text-sm font-normal text-muted-foreground">({items.length.toLocaleString("ko-KR")})</span>}
                <ChevronDown className={`ml-auto size-5 transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button> : <>{title} <span className="text-sm font-normal text-muted-foreground">({items.length.toLocaleString("ko-KR")})</span></>}
            </h2>
            {archived && expanded && !items.length && (
              completedError ? <div role="alert" className="flex items-center gap-3 text-sm text-destructive">{completedError}<Button variant="outline" onClick={() => void loadCompleted()}>다시 시도</Button></div>
              : <p role="status" className="text-sm text-muted-foreground">{loading ? "종료된 강의를 불러오는 중입니다." : "종료된 강의가 없습니다."}</p>
            )}
            {(!archived || expanded) && items.length > 0 && <div className="rounded-xl border">
              <Table aria-label={title}>
                <TableHeader><TableRow>
                  {['강의명', '광고 시작 날짜', '누적 집행비', 'DB 총합', '단톡방 총합', '랜딩접수DB 단가'].map(label => <TableHead key={label}>{label}</TableHead>)}
                  {courseMediaColumns.map(([key, label]) => <TableHead key={key} className="text-right">{label}</TableHead>)}
                  <TableHead><span className="sr-only">관리</span></TableHead>
                </TableRow></TableHeader>
                <TableBody>{items.map(dashboard => <DashboardRow key={dashboard.id} dashboard={dashboard}
                  busy={deletingId === dashboard.id} onDelete={() => void deleteDashboard(dashboard)} />)}</TableBody>
              </Table>
            </div>}
          </section>
        ))}
        {!dashboards.length && completed && !groups.some(group => group.items.length) && (
          <Card><CardContent className="flex min-h-64 flex-col items-center justify-center text-center"><span className="mb-4 grid size-12 place-items-center rounded-full bg-primary/10 text-primary"><BookOpenCheck className="size-5" /></span><h3 className="font-semibold">아직 광고성과 대시보드가 없습니다</h3><p className="mt-2 max-w-md text-sm text-muted-foreground">대시보드를 만든 뒤 사전설정에서 강의와 광고 조건을 선택하세요.</p></CardContent></Card>
        )}
      </div>
      <Dialog open={sourceSettingsOpen} onOpenChange={(open) => { if (!sourceSaving) setSourceSettingsOpen(open); }}>
        <DialogContent className="sm:max-w-xl" showCloseButton={!sourceSaving}>
          <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void saveCreativeSource(); }}>
            <DialogHeader><DialogTitle>원본 데이터 설정</DialogTitle></DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="creative-source">Google Sheets 주소</Label>
              <Input id="creative-source" type="url" required value={sourceUrl} disabled={sourceSaving} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://docs.google.com/spreadsheets/d/.../edit" />
              <p className="text-xs leading-5 text-muted-foreground">google_raw와 meta_raw 시트를 포함한 Google Sheets 주소를 입력하세요.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={sourceSaving || !sourceUrl.trim()} onClick={openSourceInNewWindow}><ExternalLink />새 창으로 열기</Button>
                <Button type="button" variant="outline" disabled={sourceSaving || !sourceUrl.trim()} onClick={() => void copySourceUrl()}><Copy />주소 복사</Button>
              </div>
            </div>
            {sourceError ? <p role="alert" className="text-sm text-destructive">{sourceError}</p> : null}
            <DialogFooter><Button type="button" variant="outline" disabled={sourceSaving} onClick={() => setSourceSettingsOpen(false)}>취소</Button><Button type="submit" disabled={sourceSaving}>{sourceSaving ? <Loader2 className="animate-spin" /> : <Save />}{sourceSaving ? "불러오는 중" : "저장하고 불러오기"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  </main>;
}
