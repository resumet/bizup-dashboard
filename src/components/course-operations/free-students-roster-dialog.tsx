"use client";

import { useEffect, useRef, useState } from "react";
import { Download, ListPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { downloadFreeStudentFile } from "./free-students-download";

type RosterCourse = { id: string; name: string; cohort: string | null; count: number };
type RosterOptions = { instructorName: string; courses: RosterCourse[] };
type PaidSelection = "includePaid" | "excludePaid";

function courseLabel(course: RosterCourse) {
  const cohort = course.cohort && formatDashboardCohort(course.cohort);
  return cohort && !course.name.endsWith(cohort) ? `${course.name} ${cohort}` : course.name;
}

export function FreeStudentsRosterDialog({ courseId, disabled }: { courseId: string; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<RosterOptions | null>(null);
  const [selection, setSelection] = useState<Record<string, PaidSelection>>({});
  const [format, setFormat] = useState<"simple" | "original">("simple");
  const [loadError, setLoadError] = useState("");
  const [creating, setCreating] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const endpoint = `/api/course-operations/${courseId}/free-students/rosters`;
  const selectedCourses = options?.courses.filter(course => selection[course.id]) ?? [];

  async function loadCourses() {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setOptions(null);
    setLoadError("");
    setSelection({});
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

  async function download() {
    if (creating || !selectedCourses.length) return;
    const request = new AbortController();
    controller.current = request;
    setCreating(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST", signal: request.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseIds: selectedCourses.map(course => course.id),
          excludePaidCourseIds: selectedCourses.filter(course => selection[course.id] === "excludePaid").map(course => course.id),
          format,
        }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.message || "명단을 만들지 못했습니다.");
      }
      await downloadFreeStudentFile(response, "무료수강생명단.xlsx");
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
          {options.courses.length ? <div className="max-h-48 divide-y overflow-y-auto rounded-md border">
            {options.courses.map(course => <label key={course.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
              <Checkbox checked={Boolean(selection[course.id])} onCheckedChange={checked => changeCourse(course.id, checked === true ? "includePaid" : null)} />
              <span className="min-w-0 flex-1 break-words">{courseLabel(course)}</span>
              <span className="whitespace-nowrap text-muted-foreground tabular-nums">{course.count.toLocaleString("ko-KR")}명</span>
            </label>)}
          </div> : <p className="text-muted-foreground">선택할 강의가 없습니다.</p>}
        </fieldset>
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
          <p className="text-muted-foreground">두 형식 모두 같은 전화번호는 한 번만 포함합니다.</p>
        </fieldset>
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
