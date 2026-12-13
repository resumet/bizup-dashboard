"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GitCompareArrows, Loader2, RotateCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ComparisonStudent, SystemNovaComparison } from "@/lib/course-orders/systemnova-comparison";
import { formatPhone } from "@/lib/jobs/filter";

type ComparisonState =
  | { status: "loading" }
  | { status: "error"; message: string; needsCourseLink?: boolean }
  | { status: "ready"; result: SystemNovaComparison };

function countLabel(count: number) {
  return `${count.toLocaleString("ko-KR")}명`;
}

function DifferenceList({ title, students }: { title: string; students: ComparisonStudent[] }) {
  return (
    <section className="min-w-0 self-start overflow-hidden rounded-lg border" aria-label={title}>
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2.5">
        <h3 className="font-semibold">{title}</h3>
        <span className="shrink-0 tabular-nums">{countLabel(students.length)}</span>
      </div>
      {students.length ? (
        <ul className="divide-y">
          {students.map((student, index) => (
            <li key={index} className="space-y-1 px-3 py-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                  {student.isEmployee && <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">임직원</Badge>}
                  <span className="min-w-0 wrap-anywhere">{student.name || "이름 미등록"}</span>
                </span>
                {student.source !== "시스템노바" && <span className="text-xs text-muted-foreground">{student.source}</span>}
              </div>
              {(student.phone || student.email) && <p className="wrap-anywhere text-xs leading-5 text-muted-foreground">
                {[formatPhone(student.phone), student.email].filter(Boolean).join(" · ")}
              </p>}
            </li>
          ))}
        </ul>
      ) : <p className="px-3 py-4 text-muted-foreground">해당 수강생이 없습니다.</p>}
    </section>
  );
}

function ComparisonResult({ result }: { result: SystemNovaComparison }) {
  const { dashboardCount, systemNovaCount, matchedCount, dashboardOnly, systemNovaOnly } = result;
  return (
    <div className="min-h-0 space-y-4 overflow-y-auto">
      <dl className="grid grid-cols-3 divide-x rounded-lg border py-3 text-center">
        {([["비즈업 대시보드", dashboardCount, "(수신 수강생 포함)"], ["시스템노바 어드민", systemNovaCount], ["양쪽 일치", matchedCount]] as const).map(([label, count, note]) => (
          <div key={label} className="flex flex-col justify-end">
            <dt className="text-xs text-muted-foreground">{label}{note && <> <span className="inline-block">{note}</span></>}</dt>
            <dd className="mt-1 font-semibold tabular-nums">{countLabel(count)}</dd>
          </div>
        ))}
      </dl>
      {dashboardOnly.length || systemNovaOnly.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <DifferenceList title="비즈업 대시보드에만 있는 수강생" students={dashboardOnly} />
          <DifferenceList title="시스템노바 어드민에만 있는 수강생" students={systemNovaOnly} />
        </div>
      ) : <p className="py-4 text-center text-muted-foreground" role="status">
        {dashboardCount || systemNovaCount ? "두 명단의 수강생이 모두 일치합니다." : "양쪽 명단에 등록된 수강생이 없습니다."}
      </p>}
    </div>
  );
}

export function PaidStudentComparisonDialog({ courseId }: { courseId: string }) {
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<ComparisonState>({ status: "loading" });
  useEffect(() => () => pending.current?.abort(), [courseId]);

  async function compare() {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setState({ status: "loading" });
    try {
      const response = await fetch(`/api/course-operations/${encodeURIComponent(courseId)}/paid-students/compare`, {
        cache: "no-store", signal: request.signal,
      });
      const body = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok) {
        setState({ status: "error", message: body.message || "수강생 명단을 불러오지 못했습니다.", needsCourseLink: body.code === "COURSE_LINK_REQUIRED" });
        return;
      }
      if (!Array.isArray(body?.dashboardOnly) || !Array.isArray(body.systemNovaOnly) ||
          ![body.dashboardCount, body.systemNovaCount, body.matchedCount].every(Number.isSafeInteger)) {
        throw new Error("수강생 비교 결과를 확인하지 못했습니다.");
      }
      setState({ status: "ready", result: body });
    } catch {
      if (!request.signal.aborted) setState({ status: "error", message: "수강생 명단을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." });
    }
  }

  return (
    <Dialog onOpenChange={open => { if (open) void compare(); else pending.current?.abort(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm"><GitCompareArrows />비교하기</Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-2xl" aria-describedby={undefined}>
        <DialogHeader className="shrink-0 pr-6"><DialogTitle>유료수강생 명단 비교</DialogTitle></DialogHeader>
        {state.status === "loading" && <p className="flex items-center gap-2 py-4 text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />두 명단을 비교하고 있습니다.
        </p>}
        {state.status === "error" && <div className="space-y-3">
          <p className="text-destructive" role="alert">{state.message}</p>
          <div className="flex flex-wrap gap-2">
            {state.needsCourseLink && <Button asChild variant="outline" size="sm">
              <Link href={`/services/course-operations/${courseId}#course-links`}>강의 링크 관리</Link>
            </Button>}
            <Button type="button" variant="outline" size="sm" onClick={() => void compare()}><RotateCw />다시 비교</Button>
          </div>
        </div>}
        {state.status === "ready" && <ComparisonResult result={state.result} />}
      </DialogContent>
    </Dialog>
  );
}
