"use client";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { isSelectableCourse } from "@/lib/course-operations/course-status";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Loader2,
  Save,
  Settings2
} from "lucide-react";
import { AdPerformanceSheetWorkspace } from "@/components/ad-performance/ad-performance-sheet-workspace";
import { AdPerformanceSummaryCards } from "@/components/ad-performance/ad-performance-summary-cards";
import { AdPerformanceOutcomeCard, AdPerformanceOutcomeMetrics } from "@/components/ad-performance/ad-performance-outcome-card";
import { AdPerformanceVisualization } from "@/components/ad-performance/ad-performance-visualization";
import type { AdPerformanceWebinarOutcome } from "@/lib/ad-performance/outcome-summary";
import { BackLink } from "@/components/layout/back-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AdPerformanceCourse, AdPerformanceDashboardData } from "@/lib/ad-performance/types";
import { toast } from "@/components/ui/toast";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { formatWebinarDate, getWebinarDayDifference } from "@/lib/course-operations/webinar-proximity";

const number = new Intl.NumberFormat("ko-KR");

function courseOptionLabel(course: AdPerformanceCourse) {
  return `(${formatDashboardCohort(course.cohort)}) ${course.name} · ${course.instructorName || "강사 미지정"}`;
}

function parseCount(value: string) {
  const parsed = Number(value.replace(/\D/gu, ""));
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

export function AdPerformanceDashboard({
  initialData,
  webinarOutcome = null,
  webinarError,
  mediaSummary,
  dayDetail,
  children,
}: {
  initialData: AdPerformanceDashboardData;
  webinarOutcome?: AdPerformanceWebinarOutcome | null;
  webinarError?: string;
  mediaSummary: ReactNode;
  dayDetail?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const [courseId, setCourseId] = useState(initialData.course?.id ?? "");
  const [startDate, setStartDate] = useState(initialData.startDate);
  const [endDate, setEndDate] = useState(initialData.endDate);
  const [totalBudget, setTotalBudget] = useState(initialData.totalBudget);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftCourseId, setDraftCourseId] = useState(
    initialData.course?.id ?? "",
  );
  const [draftStartDate, setDraftStartDate] = useState(initialData.startDate);
  const [draftEndDate, setDraftEndDate] = useState(initialData.endDate);
  const [draftTotalBudget, setDraftTotalBudget] = useState(
    initialData.totalBudget,
  );
  const [saving, setSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [sheetToolbarContainer, setSheetToolbarContainer] =
    useState<HTMLDivElement | null>(null);
  const [sheetList, setSheetList] = useState<{ url: string; spreadsheetId: string; sheets: { name: string }[] } | null>(null);
  const [sheetListError, setSheetListError] = useState("");
  const [sheetRetry, setSheetRetry] = useState(0);
  const [draftSheet, setDraftSheet] = useState("");
  const savedSheet = initialData.sheetState;
  const sourceUrl = sheetList?.url || initialData.adSourceUrl || "";
  useEffect(() => {
    if (!settingsOpen) return;
    const controller = new AbortController();
    async function loadSheets() {
      try {
        const response = await fetch(`/api/ad-performance/${initialData.id}/source-sheets/preview`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "workspace" }), signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "시트 목록을 불러오지 못했습니다.");
        if (!controller.signal.aborted) {
          setSheetList(result);
          setDraftSheet(savedSheet?.spreadsheetId === result.spreadsheetId ? savedSheet?.sheetName ?? "" : "");
        }
      } catch (error) {
        if (!controller.signal.aborted) setSheetListError(error instanceof Error ? error.message : "시트 목록을 불러오지 못했습니다.");
      }
    }
    void loadSheets();
    return () => controller.abort();
  }, [settingsOpen, sheetRetry, initialData.id, savedSheet?.sheetName, savedSheet?.spreadsheetId]);
  const pageError = initialData.loadError ?? "";
  const course = initialData.courses.find((item) => item.id === courseId) ?? null;
  const days = getWebinarDayDifference(course?.freeWebinarAt ?? "", toKoreaDate(new Date().toISOString()));
  const dDay = days === null ? "D-Day 미정" : days === 0 ? "D-Day" : days > 0 ? `D-${days}` : `D+${Math.abs(days)}`;
  const draftCourse = initialData.courses.find((item) => item.id === draftCourseId);
  const webinarDay = toKoreaDate(draftCourse?.freeWebinarAt ?? "");
  const effectiveEndDate = draftEndDate ?? webinarDay;
  const courseGroups = [
    { label: "진행 강의", courses: initialData.courses.filter(item => isSelectableCourse(item) && item.status !== "preparing") },
    { label: "준비중 강의", courses: initialData.courses.filter(item => item.status === "preparing") },
    { label: "완료된 강의", courses: initialData.courses.filter(item => item.status === "completed") },
  ].filter(group => group.courses.length > 0);

  async function saveSettings() {
    if (!draftCourseId) {
      setSettingsError("강의를 선택해 주세요.");
      return;
    }
    if (!draftStartDate) {
      setSettingsError("광고 시작일을 선택해 주세요.");
      return;
    }
    if (effectiveEndDate && effectiveEndDate < draftStartDate) {
      setSettingsError("광고 종료일은 시작일과 같거나 이후여야 합니다.");
      return;
    }
    setSaving(true);
    setSettingsError("");
    const sheetChanged = sheetList && draftSheet && (draftSheet !== savedSheet?.sheetName || sheetList.spreadsheetId !== savedSheet?.spreadsheetId);
    const settingsChanged = courseId !== draftCourseId || startDate !== draftStartDate || endDate !== draftEndDate || totalBudget !== draftTotalBudget;
    let settingsSaved = false;
    try {
      if (settingsChanged) {
        const response = await fetch(`/api/ad-performance/${initialData.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId: draftCourseId,
            startDate: draftStartDate,
            endDate: draftEndDate,
            totalBudget: draftTotalBudget,
          }),
        });
        const result = (await response.json()) as { message?: string };
        if (!response.ok) {
          throw new Error(result.message || "광고 설정을 저장하지 못했습니다.");
        }
        setCourseId(draftCourseId);
        setStartDate(draftStartDate);
        setEndDate(draftEndDate);
        setTotalBudget(draftTotalBudget);
        settingsSaved = true;
      }
      if (sheetChanged && sheetList) {
        const response = await fetch(`/api/ad-performance/${initialData.id}/source-sheet`, {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "workspace", spreadsheetId: sheetList.spreadsheetId, sheetName: draftSheet, expectedVersion: savedSheet?.version ?? 0 }),
        });
        if (!response.ok) {
          const result = await response.json();
          throw new Error(result.message || "시트 연결을 저장하지 못했습니다.");
        }
      }
      toast("광고 설정을 저장했습니다.");
      setSettingsOpen(false);
      router.refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "광고 설정을 저장하지 못했습니다.";
      toast(settingsSaved ? `강의·기간·예산은 저장했습니다. ${message}` : message, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  function openSettings() {
    setSheetList(null);
    setSheetListError("");
    setDraftSheet(savedSheet?.sheetName ?? "");
    setDraftCourseId(courseId);
    setDraftStartDate(startDate);
    setDraftEndDate(endDate);
    setDraftTotalBudget(totalBudget);
    setSettingsError("");
    setSettingsOpen(true);
  }

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-[1900px] px-5 py-8 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon-sm" asChild>
              <BackLink href="/services/ad-performance/daily">
                <ArrowLeft />돌아가기
              </BackLink>
            </Button>
            <div><h1 className="text-3xl font-semibold tracking-tight">
              {course?.name ?? "강의 미설정"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{course?.instructorName || "강사 미정"} | {course?.freeWebinarAt ? formatWebinarDate(course.freeWebinarAt) : "웨비나 미정"} | {dDay}</p></div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {courseId && <CourseHeaderActions courseId={courseId} />}
            <div
              ref={setSheetToolbarContainer}
              className="flex flex-wrap items-center gap-2"
            />
            <Button variant="outline" onClick={openSettings}>
              <Settings2 />
              사전설정
            </Button>
          </div>
        </div>

        {pageError ? (
          <Alert variant="destructive" className="mt-6">
            <AlertTriangle />
            <AlertTitle>확인이 필요합니다</AlertTitle>
            <AlertDescription>{pageError}</AlertDescription>
          </Alert>
        ) : null}

        {dayDetail}
        <AdPerformanceSummaryCards metrics={initialData.metrics} totalBudget={totalBudget} organicChannels={initialData.organicChannels} showPaidMetrics={false} />
        <div className="mt-3">
          <AdPerformanceOutcomeMetrics metrics={initialData.metrics} webinar={courseId === initialData.course?.id ? webinarOutcome : null} />
          {webinarError && <p role="alert" className="mt-2 text-sm text-destructive">{webinarError}</p>}
        </div>
        <section aria-labelledby="creative-media-summary-title" className="mt-6 space-y-3">
          <h2 id="creative-media-summary-title" className="text-xl font-semibold tracking-tight">매체별 요약</h2>
          {courseId !== (initialData.course?.id ?? "") ? <p role="status">매체별 요약을 불러오는 중입니다.</p> :
            mediaSummary ?? <p className="text-sm text-muted-foreground">사전설정에서 강의를 선택해 주세요.</p>}
        </section>
        <section aria-labelledby="course-creative-heading" className="mt-10 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-4 border-t pt-6 [&>p]:col-span-full">
          <h2 id="course-creative-heading" className="text-2xl font-semibold tracking-tight">소재성과</h2>
          {courseId === (initialData.course?.id ?? "") ? children : <p role="status">소재성과를 불러오는 중입니다.</p>}
        </section>

        <AdPerformanceSheetWorkspace
          dashboardId={initialData.id}
          dashboardStartDate={startDate}
          sheetState={initialData.sheetState}
          toolbarContainer={sheetToolbarContainer}
          unifiedUpdate
          trackingImportLabel="업데이트"
          freeChatRoomLinks={[course?.freeKakaoRoom1Link ?? "", course?.freeKakaoRoom2Link ?? ""]}
        />
        <AdPerformanceOutcomeCard collapsible metrics={initialData.metrics} webinar={courseId === initialData.course?.id ? webinarOutcome : null} courseId={courseId} />
        <AdPerformanceVisualization metrics={initialData.metrics} />
      </div>

      <Dialog open={settingsOpen} onOpenChange={open => { if (!saving) setSettingsOpen(open); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto grid-cols-[minmax(0,1fr)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>광고 사전설정</DialogTitle>
            <DialogDescription className="sr-only">
              강의, 광고 시작일과 총예산을 설정합니다.
            </DialogDescription>
          </DialogHeader>

          {settingsError ? (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>저장할 수 없습니다</AlertTitle>
              <AlertDescription>{settingsError}</AlertDescription>
            </Alert>
          ) : null}

          <fieldset disabled={saving} className="min-w-0 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ad-settings-course">강의</Label>
              <Select value={draftCourseId} onValueChange={id => {
                setDraftCourseId(id);
                setDraftEndDate(id === courseId ? endDate : null);
              }}>
                <SelectTrigger id="ad-settings-course" className="min-w-0" title={draftCourse && courseOptionLabel(draftCourse)}>
                  <SelectValue placeholder={courseGroups.length ? "강의를 선택하세요" : "선택할 강의가 없습니다"}>
                    {draftCourse && <span className="truncate">{courseOptionLabel(draftCourse)}</span>}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0 [&_[data-radix-select-viewport]]:min-w-0">
                  {courseGroups.map((group, index) => (
                    <SelectGroup key={group.label}>
                      {index > 0 && <SelectSeparator />}
                      <SelectLabel>{group.label}</SelectLabel>
                      {group.courses.map(item => (
                        <SelectItem key={item.id} value={item.id} className="whitespace-normal [overflow-wrap:anywhere]">
                          {courseOptionLabel(item)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ad-start-date">광고 시작일</Label>
                <Input
                  id="ad-start-date"
                  type="date"
                  value={draftStartDate}
                  onChange={(event) => setDraftStartDate(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ad-end-date">광고 종료일</Label>
                <Input id="ad-end-date" type="date" min={draftStartDate} value={effectiveEndDate}
                  onChange={event => setDraftEndDate(event.target.value || null)} />
                {draftEndDate ? <button type="button" className="text-xs text-primary underline" onClick={() => setDraftEndDate(null)}>
                  {webinarDay ? "웨비나 당일로 복원" : "종료일 초기화"}
                </button> : <p className="text-xs text-muted-foreground">{webinarDay ? "기본값은 웨비나 당일입니다." : "웨비나 날짜가 정해지면 자동으로 적용됩니다."}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="ad-total-budget">총예산</Label>
                <Input
                  id="ad-total-budget"
                  inputMode="numeric"
                  className="text-right tabular-nums"
                  value={
                    draftTotalBudget ? number.format(draftTotalBudget) : ""
                  }
                  placeholder="0"
                  onChange={(event) =>
                    setDraftTotalBudget(parseCount(event.target.value))
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ad-settings-source">광고 원본 데이터 주소</Label>
              <div className="flex gap-2">
                <Input id="ad-settings-source" readOnly value={sourceUrl} placeholder="등록된 원본 주소가 없습니다." />
                {sourceUrl && <Button asChild variant="outline">
                  <a href={sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />바로가기</a>
                </Button>}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ad-settings-sheet">광고성과 시트</Label>
              <Select value={draftSheet} onValueChange={setDraftSheet} disabled={saving || !sheetList?.sheets.length}>
                <SelectTrigger id="ad-settings-sheet" className="w-full">
                  <SelectValue placeholder={sheetListError ? "목록 조회 실패" : !sheetList ? "시트 목록을 불러오는 중…" : "시트 선택"}>{draftSheet || undefined}</SelectValue>
                </SelectTrigger>
                <SelectContent>{sheetList?.sheets.map(({ name }) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
              </Select>
              {sheetListError && <div className="flex items-center gap-2 text-sm"><span role="alert">{sheetListError}</span>
                <Button variant="outline" size="sm" onClick={() => { setSheetListError(""); setSheetRetry(n => n + 1); }}>다시 불러오기</Button>
              </div>}
            </div>
          </fieldset>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                취소
              </Button>
            </DialogClose>
            <Button
              type="button"
              onClick={() => void saveSettings()}
              disabled={saving || !initialData.courses.length || Boolean(initialData.loadError)}
            >
              {saving ? <Loader2 className="animate-spin" /> : <Save />}
              저장
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
