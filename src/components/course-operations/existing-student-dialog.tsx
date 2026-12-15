"use client";

import { useEffect, useState } from "react";
import { History, Loader2, RotateCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Course = { id: string; name: string; instructorName: string; cohort: string; status: string; webinarAt: string | null; sameInstructor: boolean };
type Match = { name: string; phone: string; email: string; previousCourses: { courseId: string; courseName: string; cohort: string }[] };
type State = { status: "idle" | "loading" | "ready" | "error"; message?: string; courses?: Course[]; matches?: Match[] };

const statusLabel: Record<string, string> = { preparing: "준비중", in_progress: "진행", encore: "앵콜", on_hold: "보류", completed: "완료", canceled: "취소" };
const dateValue = (value: string | null) => value ? new Date(value).getTime() : Number.NEGATIVE_INFINITY;
const courseLabel = (course: Course) => `${course.cohort ? `(${course.cohort}기) ` : ""}${course.instructorName ? `${course.instructorName} - ` : ""}${course.name}`;

function CourseChoice({ course, selected, onChange }: { course: Course; selected: boolean; onChange: (checked: boolean) => void }) {
  return <label className="flex cursor-pointer items-center gap-3 border-t px-3 py-3 hover:bg-muted/40">
    <Checkbox checked={selected} onCheckedChange={(checked) => onChange(checked === true)} />
    <span className="min-w-0 flex-1 truncate font-medium">{courseLabel(course)}</span>
    <Badge variant="secondary" className="shrink-0">완료</Badge>
  </label>;
}

export function ExistingStudentDialog({ courseId }: { courseId: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ status: "idle" });
  const [selected, setSelected] = useState<string[]>([]);

  async function loadCourses() {
    setState({ status: "loading" });
    try {
      const response = await fetch(`/api/course-operations/${encodeURIComponent(courseId)}/paid-students/existing`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "기존 강의 목록을 불러오지 못했습니다.");
      const courses = [...(body.courses ?? [])].sort((a: Course, b: Course) => Number(b.sameInstructor) - Number(a.sameInstructor) || dateValue(b.webinarAt) - dateValue(a.webinarAt));
      setState({ status: "ready", courses });
      setSelected([]);
    } catch (error) { setState({ status: "error", message: error instanceof Error ? error.message : "기존 강의 목록을 불러오지 못했습니다." }); }
  }

  async function compare() {
    if (!selected.length) return;
    setState((current) => ({ ...current, status: "loading" }));
    try {
      const response = await fetch(`/api/course-operations/${encodeURIComponent(courseId)}/paid-students/existing`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ courseIds: selected }), cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "기존 수강생을 비교하지 못했습니다.");
      setState((current) => ({ ...current, status: "ready", matches: body.matches ?? [] }));
    } catch (error) { setState((current) => ({ ...current, status: "error", message: error instanceof Error ? error.message : "기존 수강생을 비교하지 못했습니다." })); }
  }

  useEffect(() => { if (open) void loadCourses(); }, [open]);
  const courses = state.courses ?? [];
  const hasResult = Array.isArray(state.matches);

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant="outline" size="sm"><History />기존수강생 확인</Button></DialogTrigger>
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-3xl" aria-describedby={undefined}>
      <DialogHeader className="shrink-0 pr-6"><DialogTitle>기존수강생 확인</DialogTitle></DialogHeader>
      {state.status === "loading" && !courses.length && <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />기존 강의와 수강생을 확인하는 중입니다.</p>}
      {state.status === "error" && <div className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm"><p className="text-destructive" role="alert">{state.message}</p><Button type="button" variant="outline" size="sm" onClick={() => void loadCourses()}><RotateCw />다시 시도</Button></div>}
      {courses.length > 0 && !hasResult && <>
        <p className="text-sm text-muted-foreground">이번 강의와 비교할 기존 강의를 선택하세요. 완료된 강의도 선택할 수 있습니다.</p>
        <div className="min-h-0 overflow-y-auto rounded-lg border divide-y">
          <div className="px-3 py-2 text-xs font-semibold text-muted-foreground">같은 강사 강의 ({courses.filter((course) => course.sameInstructor).length})</div>
          {courses.filter((course) => course.sameInstructor).map((course) => <CourseChoice key={course.id} course={course} selected={selected.includes(course.id)} onChange={(checked) => setSelected((current) => checked ? [...current, course.id] : current.filter((id) => id !== course.id))} />)}
          {courses.some((course) => !course.sameInstructor) && <details>
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted/40">다른 강사 강의 ({courses.filter((course) => !course.sameInstructor).length})</summary>
            {courses.filter((course) => !course.sameInstructor).map((course) => <CourseChoice key={course.id} course={course} selected={selected.includes(course.id)} onChange={(checked) => setSelected((current) => checked ? [...current, course.id] : current.filter((id) => id !== course.id))} />)}
          </details>}
          {false && courses.map((course) => <label key={course.id} className="flex cursor-pointer items-center gap-3 px-3 py-3 hover:bg-muted/40">
            <Checkbox checked={selected.includes(course.id)} onCheckedChange={(checked) => setSelected((current) => checked ? [...current, course.id] : current.filter((id) => id !== course.id))} />
            <span className="min-w-0 flex-1 truncate font-medium">{courseLabel(course)}</span>
            <Badge variant="secondary" className="shrink-0">{statusLabel[course.status] ?? (course.status || "상태 미지정")}</Badge>
          </label>)}
        </div>
        <div className="flex justify-end"><Button type="button" onClick={() => void compare()} disabled={!selected.length || state.status === "loading"}>선택 강의와 비교</Button></div>
      </>}
      {hasResult && <>
        <div className="flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">이번 강의 유료수강생 중 기존 수강 이력이 있는 사람입니다.</p><Button type="button" variant="outline" size="sm" onClick={() => setState({ status: "ready", courses })}>다른 강의 선택</Button></div>
        <div className="min-h-0 overflow-y-auto rounded-lg border divide-y">
          {(state.matches ?? []).length ? (state.matches ?? []).map((match) => <div key={`${match.name}-${match.phone}-${match.email}`} className="grid gap-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="min-w-0"><p className="font-medium">{match.name || "이름 미입력"}</p><p className="wrap-anywhere text-xs text-muted-foreground">{[match.phone, match.email].filter(Boolean).join(" · ") || "연락처 정보 없음"}</p></div>
            <div className="flex flex-wrap gap-1.5">{match.previousCourses.map((course) => <Badge key={course.courseId} variant="secondary">{course.cohort ? `(${course.cohort}기) ` : ""}{course.courseName}</Badge>)}</div>
          </div>) : <p className="px-3 py-8 text-center text-sm text-muted-foreground">선택한 강의를 이전에 수강한 사람이 없습니다.</p>}
        </div>
      </>}
      {!courses.length && state.status === "ready" && <p className="py-8 text-center text-sm text-muted-foreground">선택할 기존 강의가 없습니다.</p>}
    </DialogContent>
  </Dialog>;
}
