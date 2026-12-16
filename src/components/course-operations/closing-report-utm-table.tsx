"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { CourseClosingReportData } from "@/lib/course-operations/closing-report-server";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const columns = [
  ["source", "유입경로"], ["medium", "매체/채널"], ["applicants", "신청자"], ["payers", "결제자"],
  ["conversion", "결제 전환율"], ["revenue", "결제금액"], ["share", "전체 매출 기여율"],
] as const;
type Column = typeof columns[number][0];
const percent = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 2 });

export function ClosingReportUtmTable({ rows, totalRevenue }: { rows: CourseClosingReportData["utms"]; totalRevenue: number }) {
  const [sort, setSort] = useState<{ key: Column; ascending: boolean }>({ key: "applicants", ascending: false });
  const sorted = rows.map(row => ({
    ...row, conversion: row.payers / row.applicants, share: totalRevenue > 0 ? row.revenue / totalRevenue : 0,
  })).sort((a, b) => {
    const left = a[sort.key], right = b[sort.key];
    const comparison = typeof left === "string" ? left.localeCompare(String(right), "ko", { numeric: true }) : left - Number(right);
    return sort.ascending ? comparison : -comparison;
  });

  const totals = sorted.reduce((sum, row) => ({
    applicants: sum.applicants + row.applicants,
    payers: sum.payers + row.payers,
    revenue: sum.revenue + row.revenue,
    conversion: sum.conversion + row.conversion,
  }), { applicants: 0, payers: 0, revenue: 0, conversion: 0 });

  return <Table>
    <TableHeader><TableRow>{columns.map(([key, label]) => {
      const active = key === sort.key;
      const isText = key === "source" || key === "medium";
      const Icon = active ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown;
      return <TableHead key={key} scope="col" aria-sort={active ? (sort.ascending ? "ascending" : "descending") : undefined}
        className={isText ? "text-left" : "text-right"}>
        <button type="button" className="inline-flex items-center gap-1 whitespace-nowrap py-2"
          onClick={() => setSort({ key, ascending: active ? !sort.ascending : isText })}>
          {label}<Icon className="size-3.5" aria-hidden="true" />
        </button>
      </TableHead>;
    })}</TableRow></TableHeader>
    <TableBody>{sorted.map(row => (
      <TableRow key={JSON.stringify([row.source, row.medium])}>
        <TableCell>{row.source}</TableCell><TableCell>{row.medium}</TableCell>
        <TableCell className="text-right">{row.applicants.toLocaleString("ko-KR")}명</TableCell>
        <TableCell className="text-right">{row.payers ? <Dialog>
          <DialogTrigger asChild>
            <button type="button" aria-label={`${row.source} / ${row.medium} 결제자 명단 보기`} className="text-primary underline underline-offset-4">
              {row.payers.toLocaleString("ko-KR")}명
            </button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} className="sm:max-w-3xl">
            <DialogHeader><DialogTitle>{row.source} / {row.medium} 결제자 {row.payers.toLocaleString("ko-KR")}명</DialogTitle></DialogHeader>
            <div className="max-h-[65vh] overflow-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>이름</TableHead><TableHead>전화번호</TableHead><TableHead>이메일</TableHead><TableHead className="text-right">결제금액</TableHead>
                </TableRow></TableHeader>
                <TableBody>{row.details.map(person => (
                  <TableRow key={JSON.stringify([person.phone, person.email])}>
                    <TableCell>{person.name || "—"}</TableCell><TableCell>{person.phone || "—"}</TableCell>
                    <TableCell>{person.email || "—"}</TableCell><TableCell className="text-right">{person.amount.toLocaleString("ko-KR")}원</TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            </div>
          </DialogContent>
        </Dialog> : "0명"}</TableCell>
        <TableCell className="text-right">{percent.format(row.conversion)}</TableCell>
        <TableCell className="text-right">{row.revenue.toLocaleString("ko-KR")}원</TableCell>
        <TableCell className="text-right">{totalRevenue > 0 ? percent.format(row.share) : "—"}</TableCell>
      </TableRow>
    ))}</TableBody>
    <TableFooter><TableRow>
      <th scope="row" colSpan={2} className="p-2 text-left">총합</th>
      <TableCell className="text-right">{totals.applicants.toLocaleString("ko-KR")}명</TableCell>
      <TableCell className="text-right">{totals.payers.toLocaleString("ko-KR")}명</TableCell>
      <TableCell className="text-right">평균 {rows.length ? percent.format(totals.conversion / rows.length) : "—"}</TableCell>
      <TableCell className="text-right">{totals.revenue.toLocaleString("ko-KR")}원</TableCell>
      <TableCell className="text-right">{totalRevenue > 0 ? percent.format(totals.revenue / totalRevenue) : "—"}</TableCell>
    </TableRow></TableFooter>
  </Table>;
}
