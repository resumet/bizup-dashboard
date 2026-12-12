"use client";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { isSelectableCourse } from "@/lib/course-operations/course-status";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Save,
  Settings2
} from "lucide-react";
import { AdPerformanceSheetWorkspace } from "@/components/ad-performance/ad-performance-sheet-workspace";
import { AdPerformanceSummaryCards } from "@/components/ad-performance/ad-performance-summary-cards";
import { AdPerformanceOutcomeCard } from "@/components/ad-performance/ad-performance-outcome-card";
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
import { ToastNotice } from "@/components/ui/toast";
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
  children,
}: {
  initialData: AdPerformanceDashboardData;
  webinarOutcome?: AdPerformanceWebinarOutcome | null;
  webinarError?: string;
  mediaSummary: ReactNode;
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
  const [notice, setNotice] = useState("");
  const [sheetToolbarContainer, setSheetToolbarContainer] =
    useState<HTMLDivElement | null>(null);
  const [sourceConnectionContainer, setSourceConnectionContainer] = useState<HTMLDivElement | null>(null);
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
    setNotice("");
    try {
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
      setNotice("광고 설정을 저장했습니다.");
      setSettingsOpen(false);
      router.refresh();
    } catch (caught) {
      setSettingsError(
        caught instanceof Error ? caught.message : "광고 설정을 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }

  function openSettings() {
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
        <ToastNotice message={notice} onDismiss={() => setNotice("")} />

        <AdPerformanceSummaryCards metrics={initialData.metrics} totalBudget={totalBudget} organicChannels={initialData.organicChannels} showPaidMetrics={false} />
        <section aria-labelledby="creative-media-summary-title" className="mt-6 space-y-3">
          <h2 id="creative-media-summary-title" className="text-xl font-semibold tracking-tight">매체별 요약</h2>
          {courseId !== (initialData.course?.id ?? "") ? <p role="status">매체별 요약을 불러오는 중입니다.</p> :
            mediaSummary ?? <p className="text-sm text-muted-foreground">사전설정에서 강의를 선택해 주세요.</p>}
        </section>
        <AdPerformanceOutcomeCard collapsible metrics={initialData.metrics} webinar={courseId === initialData.course?.id ? webinarOutcome : null} courseId={courseId} error={webinarError} />
        <AdPerformanceVisualization metrics={initialData.metrics} />

        <AdPerformanceSheetWorkspace
          dashboardId={initialData.id}
          dashboardStartDate={startDate}
          sheetState={initialData.sheetState}
          toolbarContainer={sheetToolbarContainer}
          sourceConnectionContainer={sourceConnectionContainer}
          onSourceConnectionOpen={() => setSettingsOpen(false)}
          unifiedUpdate
          trackingImportLabel="업데이트"
          freeChatRoomLinks={[course?.freeKakaoRoom1Link ?? "", course?.freeKakaoRoom2Link ?? ""]}
        />
        <section aria-labelledby="course-creative-heading" className="mt-10 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-4 border-t pt-6 [&>p]:col-span-full">
          <h2 id="course-creative-heading" className="text-2xl font-semibold tracking-tight">소재성과</h2>
          {courseId === (initialData.course?.id ?? "") ? children : <p role="status">소재성과를 불러오는 중입니다.</p>}
        </section>
      </div>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-md">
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

          <div className="space-y-4">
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
          </div>

          <div ref={setSourceConnectionContainer} className="flex flex-wrap gap-2" />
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
