"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, GitCompareArrows, Loader2, RotateCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { ComparisonStudent, EnrollmentReport, SystemNovaComparison } from "@/lib/course-orders/systemnova-comparison";
import { formatPhone } from "@/lib/jobs/filter";

type ComparisonState =
  | { status: "loading" }
  | { status: "error"; message: string; needsCourseLink?: boolean }
  | { status: "ready"; result: EnrollmentReport };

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

const statuses = {
  missing: ["등록 누락 의심", "bg-red-100 text-red-800"],
  review: ["확인 필요", "bg-amber-100 text-amber-900"],
  registered: ["등록 일치", "bg-emerald-100 text-emerald-800"],
} as const;

async function copyContact(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast("연락처를 복사했습니다.");
  } catch {
    toast("연락처를 복사하지 못했습니다.", {tone:"error"});
  }
}

function EnrollmentResult({result, refresh}: {result: EnrollmentReport; refresh: () => void}) {
  const [filter, setFilter] = useState<"all" | keyof typeof statuses>("all");
  const [scope, setScope] = useState<"all" | "cash" | "manual">("all");
  const [query, setQuery] = useState("");
  const keyword = query.replace(/[\s-]/g,"").toLowerCase();
  const rows = result.checks.filter(row => (scope === "all" || row[scope]) &&
    (!keyword || [row.name,row.phone,row.email,...row.payers,...row.options].some(value =>
      value.replace(/[\s-]/g,"").toLowerCase().includes(keyword))));
  const visible = rows.filter(row => filter === "all" || row.status === filter);
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-auto text-xs text-muted-foreground">
        {new Date(result.checkedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})} 조회
      </span>
      <Button asChild variant="outline" size="sm">
        <a href={`https://admin.systemnova.co.kr/courses/${result.novaCourseId}/students`} target="_blank" rel="noopener noreferrer">
          시스템노바 수강생 관리 <ExternalLink />
        </a>
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={refresh}><RotateCw />다시 비교</Button>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {(["all","cash","manual"] as const).map(key =>
        <Button type="button" key={key} size="sm" aria-pressed={scope===key} variant={scope===key?"default":"outline"}
          onClick={()=>{setScope(key); setFilter("all");}}>
          {{all:"전체",cash:"현금결제",manual:"수동추가"}[key]} {countLabel(result.checks.filter(row=>key==="all" || row[key]).length)}
        </Button>)}
      <Input type="search" className="h-8 min-w-44 flex-1" aria-label="수강생 검색" placeholder="이름, 전화번호, 이메일, 옵션 검색"
        value={query} onChange={event=>setQuery(event.target.value)} />
    </div>
    <div className="flex flex-wrap gap-2">
      {(["all","missing","review","registered"] as const).map(key =>
        <button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}
          className={`rounded-md px-2.5 py-1.5 text-xs font-medium aria-pressed:ring-2 aria-pressed:ring-primary ${key==="all"?"bg-muted":statuses[key][1]}`}>
          {key==="all"?"전체 상태":statuses[key][0]} {countLabel(rows.filter(row=>key==="all" || row.status===key).length)}
        </button>)}
    </div>
    <p className="text-xs text-muted-foreground">실수강생의 등록 여부를 비교합니다. 등록이 일치해도 다시보기가 안 되면 시스템노바에서 로그인 계정과 수강 기간, 영상 권한을 확인하세요.</p>
    <div className="shrink-0 overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[660px] text-left text-sm">
        <thead className="bg-muted text-xs"><tr>{["등록 상태","대시보드 실수강생","결제 정보","시스템노바 계정"].map(title=><th key={title} className="p-3">{title}</th>)}</tr></thead>
        <tbody>{visible.map((row,index) => (
          <tr key={index} className="border-t align-top">
            <td className="p-3"><Badge className={statuses[row.status][1]}>{statuses[row.status][0]}</Badge>
              <p className="mt-1 text-xs text-muted-foreground">{row.reason}</p></td>
            <td className="p-3"><strong>{row.name || "이름 미등록"}</strong>
              <div className="flex items-center gap-1 whitespace-nowrap">{formatPhone(row.phone)}
                {(row.phone || row.email) && <button type="button" className="p-1" aria-label={`${row.name} 연락처 복사`} onClick={()=>void copyContact(row.phone || row.email)}><Copy className="size-3.5" /></button>}
              </div><span className="text-xs wrap-anywhere">{row.email}</span></td>
            <td className="max-w-56 p-3 wrap-anywhere">
              {row.cash && <Badge className="mr-1 bg-blue-100 text-blue-800">현금결제</Badge>}
              {row.manual && <Badge variant="secondary">수동추가</Badge>}
              <div>{row.options.join(" · ") || "옵션 없음"}</div>
              {!!row.payers.length && <div className="text-xs text-muted-foreground">결제자 {row.payers.join(", ")}</div>}
            </td>
            <td className="p-3">{row.account ? <>{row.account.name}<div>{formatPhone(row.account.phone)}</div>
              <span className="text-xs wrap-anywhere">{row.account.email}</span></> : "—"}</td>
          </tr>
        ))}</tbody>
      </table>
      {!visible.length && <p className="p-4 text-center text-muted-foreground">해당 수강생이 없습니다.</p>}
    </div>
    <details><summary className="cursor-pointer py-2 font-medium">결제자 포함 양쪽 명단 차이 보기</summary>
      <ComparisonResult result={result} />
    </details>
  </>;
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
      if (!Array.isArray(body?.checks) || !Array.isArray(body.dashboardOnly) || !Array.isArray(body.systemNovaOnly) ||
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
        <Button type="button" variant="outline" size="sm"><GitCompareArrows />시스템노바 수강생 비교</Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto sm:max-w-5xl" aria-describedby={undefined}>
        <DialogHeader className="shrink-0 pr-6"><DialogTitle>시스템노바 수강생 비교</DialogTitle></DialogHeader>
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
        {state.status === "ready" && <EnrollmentResult result={state.result} refresh={()=>void compare()} />}
      </DialogContent>
    </Dialog>
  );
}
