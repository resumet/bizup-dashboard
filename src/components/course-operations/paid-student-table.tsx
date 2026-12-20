"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatOrderStudentPhone } from "@/lib/course-orders/student-roster";
import type { StudentHistory } from "@/lib/course-operations/paid-student-analysis";

const pageSize = 30;
const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const format = (value: number) => number.format(value);
const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\s·-]/gu, "");
type Labels = Record<string, string>;

function Courses({ ids, labels, free = false, amounts }: {
  ids: string[]; labels: Labels; free?: boolean; amounts?: number[];
}) {
  if (!ids.length) return <span className="text-muted-foreground">—</span>;
  const items = ids.map((id, index) => (
    <li key={id} className="space-y-0.5">
      <Link prefetch={false} className="break-keep hover:underline underline-offset-4"
        href={free ? `/services/course-operations/${id}/free-students` : `/services/course-operations/students-settlements/${id}`}>
        {labels[id]}
      </Link>
      {amounts && ids.length > 1 && <div className="text-xs tabular-nums text-muted-foreground">{format(amounts[index])}원</div>}
    </li>
  ));
  return (
    <>
      <ul className="space-y-2">{items.slice(0, 3)}</ul>
      {items.length > 3 && <details className="mt-2">
        <summary className="cursor-pointer text-xs font-medium text-primary">추가 {format(items.length - 3)}개 강의</summary>
        <ul className="mt-2 space-y-2">{items.slice(3)}</ul>
      </details>}
    </>
  );
}

export function PaidStudentTable({ students, labels }: { students: StudentHistory[]; labels: Labels }) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("paid");
  const [page, setPage] = useState(0);
  const results = useMemo(() => {
    const search = normalize(query);
    const matches = (id: string) => normalize(labels[id]).includes(search);
    const rows = students.filter(student => {
      if (filter === "repeat" && student.paid.length < 2) return false;
      if (filter === "roster" && !student.enrolled.length) return false;
      if (filter === "unpaid" && student.paid.length) return false;
      if (filter === "noApplication" && student.applied.length) return false;
      if (!search) return true;
      if (scope === "all" && [student.name, student.phone, student.email].some(value => normalize(value).includes(search))) return true;
      return ((scope === "all" || scope === "applied") && student.applied.some(matches))
        || ((scope === "all" || scope === "enrolled") && student.enrolled.some(matches))
        || ((scope === "all" || scope === "paid") && student.paid.some(item => matches(item.courseId)));
    });
    if (sort === "amount") rows.sort((a, b) => b.amount - a.amount);
    if (sort === "applied") rows.sort((a, b) => b.applied.length - a.applied.length);
    if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name, "ko"));
    return rows;
  }, [filter, labels, query, scope, sort, students]);

  const pages = Math.ceil(results.length / pageSize);
  const start = page * pageSize;
  const summary = [
    ["유료 수강 명단", format(results.filter(row => row.enrolled.length).length) + "명"],
    ["결제자", format(results.filter(row => row.paid.length).length) + "명"],
    ["2개 이상 강의 결제", format(results.filter(row => row.paid.length >= 2).length) + "명"],
    ["실결제액 합계", format(results.reduce((sum, row) => sum + row.amount, 0)) + "원"],
  ];
  const selectClass = "h-10 rounded-lg border border-input bg-background px-2 text-sm";

  return (
    <>
      <dl className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 xl:grid-cols-4">
        {summary.map(([label, value]) => <div key={label} className="bg-card px-5 py-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <section aria-label="수강생별 신청 및 결제 내역" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="검색 범위" className={selectClass} value={scope} onChange={event => { setScope(event.target.value); setPage(0); }}>
            <option value="all">전체 검색</option>
            <option value="applied">무료 신청 강의</option>
            <option value="enrolled">유료 수강 강의</option>
            <option value="paid">결제 강의</option>
          </select>
          <div className="relative min-w-48 flex-1 md:max-w-md">
            <Search aria-hidden className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input aria-label="수강생 및 강의 검색" type="search" className="pl-9" value={query}
              placeholder={scope === "all" ? "이름, 전화번호, 이메일, 강사명, 강의명" : "강사명, 강의명, 기수"}
              onChange={event => { setQuery(event.target.value); setPage(0); }} />
          </div>
          <select aria-label="수강생 필터" className={selectClass} value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
            <option value="all">전체 수강생·결제자</option>
            <option value="roster">유료 수강 명단만</option>
            <option value="repeat">2개 이상 강의 결제</option>
            <option value="noApplication">무료 신청 기록 없음</option>
            <option value="unpaid">본인 결제 기록 없음</option>
          </select>
          <select aria-label="정렬" className={selectClass} value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}>
            <option value="paid">결제 강의 많은 순</option>
            <option value="amount">실결제액 높은 순</option>
            <option value="applied">무료 신청 많은 순</option>
            <option value="name">이름순</option>
          </select>
          <span className="ml-auto whitespace-nowrap text-sm tabular-nums" aria-live="polite">총 {format(results.length)}명</span>
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[990px] table-fixed text-left text-sm">
            <caption className="sr-only">수강생별 무료 신청, 유료 수강, 결제 강의 및 실결제액</caption>
            <thead className="border-b bg-muted/60 text-muted-foreground">
              <tr>
                <th scope="col" className="w-[19%] px-4 py-3">수강생 · 연락처</th>
                <th scope="col" className="px-4 py-3">무료 신청 강의</th>
                <th scope="col" className="px-4 py-3">유료 수강 명단</th>
                <th scope="col" className="px-4 py-3">결제 강의</th>
                <th scope="col" className="w-36 px-4 py-3 text-right">실결제액</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {results.slice(start, start + pageSize).map(student => (
                <tr key={student.rowId} className="align-top hover:bg-muted/25">
                  <th scope="row" className="space-y-1 px-4 py-4 font-normal">
                    <div className="font-semibold">{student.name || "이름 미등록"}</div>
                    <div className="text-xs text-muted-foreground">{formatOrderStudentPhone(student.phone)}</div>
                    {student.email && <div className="break-all text-xs text-muted-foreground">{student.email}</div>}
                  </th>
                  <td className="px-4 py-4"><Courses ids={student.applied} labels={labels} free /></td>
                  <td className="px-4 py-4"><Courses ids={student.enrolled} labels={labels} /></td>
                  <td className="px-4 py-4"><Courses ids={student.paid.map(item => item.courseId)} labels={labels}
                    amounts={student.paid.map(item => item.amount)} /></td>
                  <td className="px-4 py-4 text-right tabular-nums">
                    {student.paid.length ? <><strong>{format(student.amount)}원</strong>
                      <div className="mt-1 text-xs text-muted-foreground">{format(student.paid.length)}개 강의</div></> : "—"}
                  </td>
                </tr>
              ))}
              {!results.length && <tr><td colSpan={5} className="px-4 py-14 text-center text-muted-foreground">
                {students.length ? "검색 조건에 맞는 수강생이 없습니다." : "저장된 유료 수강생이나 결제 기록이 없습니다."}
              </td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && <nav aria-label="명단 페이지" className="flex items-center justify-end gap-3 text-sm tabular-nums">
          <Button variant="outline" size="sm" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft />이전</Button>
          {format(page + 1)} / {format(pages)}
          <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>다음<ChevronRight /></Button>
        </nav>}
      </section>
    </>
  );
}
