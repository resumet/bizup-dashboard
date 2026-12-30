"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, ListPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { downloadResponseFile } from "@/lib/download-file";

type RosterCourse = { id: string; name: string; cohort: string | null; instructorName: string; count: number; showInitially: boolean };
type RosterOptions = { instructorName: string; courses: RosterCourse[] };
type PaidSelection = "includePaid" | "excludePaid";
import { CALL_SALES_COST_PER_PERSON } from "@/lib/cash-ledger/daily-flow";

function courseLabel(course: RosterCourse) {
  const cohort = course.cohort && formatDashboardCohort(course.cohort);
  const name = cohort && !course.name.endsWith(cohort) ? `${course.name} ${cohort}` : course.name;
  return course.showInitially ? name : `${course.instructorName || "강사 미지정"} · ${name}`;
}

export function FreeStudentsRosterDialog({ courseId, disabled }: { courseId: string; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<RosterOptions | null>(null);
  const [showAllCourses, setShowAllCourses] = useState(false);
  const [selection, setSelection] = useState<Record<string, PaidSelection>>({});
  const [format, setFormat] = useState<"simple" | "original">("simple");
  const [includeCallSalesContacts, setIncludeCallSalesContacts] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [creating, setCreating] = useState(false);
  const [estimate, setEstimate] = useState<{ key: string; count: number } | { key: string; error: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const endpoint = `/api/course-operations/${courseId}/free-students/rosters`;
  const selectedCourses = options?.courses.filter(course => selection[course.id]) ?? [];
  const instructorCourses = options?.courses.filter(course => course.showInitially) ?? [];
  const otherCourses = options?.courses.filter(course => !course.showInitially) ?? [];
  const rosterSelection = {
    includeCallSalesContacts,
    courseIds: selectedCourses.map(course => course.id),
    excludePaidCourseIds: selectedCourses.filter(course => selection[course.id] === "excludePaid").map(course => course.id),
  };
  // Both workbook formats contain the same people.
  const estimateKey = selectedCourses.length ? JSON.stringify({ ...rosterSelection, format: "simple", estimate: true }) : "";
  const currentEstimate = estimate?.key === estimateKey ? estimate : null;
  const count = !estimateKey ? 0 : currentEstimate && "count" in currentEstimate ? currentEstimate.count : null;

  useEffect(() => {
    if (!open || !estimateKey) return;
    const request = new AbortController();
    async function loadEstimate() {
      try {
        const response = await fetch(endpoint, {
          method: "POST", signal: request.signal, headers: { "Content-Type": "application/json" }, body: estimateKey,
        });
        const result = await response.json();
        if (!response.ok || !Number.isSafeInteger(result.count) || result.count < 0) {
          throw new Error(result.message || "예상 비용을 계산하지 못했습니다.");
        }
        if (!request.signal.aborted) setEstimate({ key: estimateKey, count: result.count });
      } catch (reason) {
        if (!request.signal.aborted) setEstimate({ key: estimateKey, error: reason instanceof Error ? reason.message : "예상 비용을 계산하지 못했습니다." });
      }
    }
    const timer = window.setTimeout(() => void loadEstimate(), 200);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [open, endpoint, estimateKey, retry]);

  async function loadCourses() {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setOptions(null);
    setShowAllCourses(false);
    setLoadError("");
    setSelection({});
    setEstimate(null);
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: request.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "강의 목록을 불러오지 못했습니다.");
      const data: RosterOptions = result;
      if (request.signal.aborted) return;
      setOptions(data);
      if (data.courses.some(course => course.id === courseId && course.count > 0)) {
        setSelection({ [courseId]: "includePaid" });
      }
    } catch (reason) {
      if (!request.signal.aborted) setLoadError(reason instanceof Error ? reason.message : "강의 목록을 불러오지 못했습니다.");
    }
  }

  function changeOpen(next: boolean) {
    controller.current?.abort();
    setOpen(next);
    setCreating(false);
    if (next) {
      setFormat("simple");
      setIncludeCallSalesContacts(false);
      void loadCourses();
    }
  }

  function changeCourse(id: string, mode: PaidSelection | null) {
    setSelection(current => {
      const next = { ...current };
      if (mode) next[id] = mode;
      else delete next[id];
      return next;
    });
  }

  function renderCourseChoice(course: RosterCourse) {
    return <label key={course.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
      <Checkbox checked={Boolean(selection[course.id])} onCheckedChange={checked => changeCourse(course.id, checked === true ? "includePaid" : null)} />
      <span className="min-w-0 flex-1 break-words">{courseLabel(course)}</span>
      <span className="whitespace-nowrap text-muted-foreground tabular-nums">{course.count.toLocaleString("ko-KR")}명</span>
    </label>;
  }

  async function download() {
    if (creating || !selectedCourses.length) return;
    const request = new AbortController();
    controller.current = request;
    setCreating(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST", signal: request.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...rosterSelection, format }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.message || "명단을 만들지 못했습니다.");
      }
      await downloadResponseFile(response, "무료수강생명단.xlsx");
      if (request.signal.aborted) return;
      const count = response.headers.get("X-Contact-Count");
      toast(count === null ? "명단을 다운로드했습니다." : `명단 ${Number(count).toLocaleString("ko-KR")}건을 다운로드했습니다.`);
      changeOpen(false);
    } catch (reason) {
      if (!request.signal.aborted) toast(reason instanceof Error ? reason.message : "명단을 만들지 못했습니다.", { tone: "error" });
    } finally {
      if (!request.signal.aborted) setCreating(false);
    }
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild><Button type="button" variant="outline" disabled={disabled}><ListPlus />명단 만들기</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle>명단 만들기</DialogTitle></DialogHeader>
      {loadError ? <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">{loadError}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => void loadCourses()}>다시 불러오기</Button>
      </div> : !options ? <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />강의 목록을 불러오는 중입니다.</p> : <>
        <fieldset disabled={creating} className="min-w-0 space-y-2">
          <legend className="font-semibold">{options.instructorName ? `${options.instructorName} 강의 선택` : "강의 선택"}</legend>
          {instructorCourses.length ? <div className="divide-y rounded-md border">
            {instructorCourses.map(renderCourseChoice)}
          </div> : <p className="text-muted-foreground">선택할 강의가 없습니다.</p>}
        </fieldset>
        {otherCourses.length > 0 && <div className="space-y-2">
          <Button type="button" variant="outline" size="sm" disabled={creating} className="w-full"
            aria-expanded={showAllCourses} aria-controls="roster-other-courses" onClick={() => setShowAllCourses(value => !value)}>
            <ChevronDown className={showAllCourses ? "rotate-180" : undefined} />다른 강사 강의 {showAllCourses ? "접기" : "더 보기"} ({otherCourses.length.toLocaleString("ko-KR")}개)
          </Button>
          <fieldset id="roster-other-courses" aria-label="다른 강사 강의" hidden={!showAllCourses} disabled={creating}
            className="max-h-64 divide-y overflow-y-auto rounded-md border">
            {showAllCourses && otherCourses.map(renderCourseChoice)}
          </fieldset>
        </div>}
        <fieldset disabled={creating} className="min-w-0 space-y-2">
          <legend className="font-semibold">기존 결제자 제외</legend>
          {selectedCourses.length ? <>
            <p className="text-muted-foreground">체크한 강의의 결제자는 완성된 명단 전체에서 제외합니다.</p>
            <div className="max-h-40 divide-y overflow-y-auto rounded-md border">
              {selectedCourses.map(course => <label key={course.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                <Checkbox checked={selection[course.id] === "excludePaid"} onCheckedChange={checked => changeCourse(course.id, checked === true ? "excludePaid" : "includePaid")} />
                <span className="min-w-0 break-words">{courseLabel(course)} 결제자 제외</span>
              </label>)}
            </div>
          </> : <p className="text-muted-foreground">먼저 명단에 포함할 강의를 선택해 주세요.</p>}
        </fieldset>
        <fieldset disabled={creating} className="min-w-0 space-y-2">
          <legend className="font-semibold">명단 형식</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="free-students-roster-format" className="accent-primary" checked={format === "simple"} onChange={() => setFormat("simple")} />
              단순명단 (이름·전화번호)
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="free-students-roster-format" className="accent-primary" checked={format === "original"} onChange={() => setFormat("original")} />
              원본명단 (모든 정보)
            </label>
          </div>
          <p className="text-muted-foreground">두 형식 모두 010 휴대폰 번호가 있는 사람만 포함하며, 같은 번호는 한 번만 포함합니다.</p>
        </fieldset>
        <div className="rounded-lg border bg-muted/40 px-4 py-3 text-sm" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">예상 콜세일즈 비용</span>
            {count !== null && <strong className="text-lg tabular-nums">{(count * CALL_SALES_COST_PER_PERSON).toLocaleString("ko-KR")}원</strong>}
          </div>
          {count !== null ? <p className="text-muted-foreground">최종 명단 {count.toLocaleString("ko-KR")}명 × 1인당 {CALL_SALES_COST_PER_PERSON.toLocaleString("ko-KR")}원</p>
            : currentEstimate && "error" in currentEstimate ? <div className="flex items-center justify-between gap-2">
              <span className="text-destructive">{currentEstimate.error}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => { setEstimate(null); setRetry(value => value + 1); }}>다시 계산</Button>
            </div> : <p className="text-muted-foreground">최종 인원을 계산 중입니다.</p>}
          <label className="mt-2 flex cursor-pointer items-center gap-2">
            <Checkbox checked={includeCallSalesContacts} disabled={creating}
              onCheckedChange={checked => setIncludeCallSalesContacts(checked === true)} />
            콜 세일즈용 구라 명단 랜덤 추가
          </label>
        </div>
      </>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => changeOpen(false)}>닫기</Button>
        <Button type="button" disabled={creating || !selectedCourses.length} onClick={() => void download()}>
          {creating ? <Loader2 className="animate-spin" /> : <Download />}{creating ? "명단 생성 중" : "엑셀 다운로드"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
