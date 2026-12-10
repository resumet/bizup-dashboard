"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { FieldMcnRow } from "@/lib/free-students/field-mcn";

const columns = [
  ["name", "이름"], ["phone", "전화번호"], ["email", "이메일"], ["appliedAt", "신청일시 (KST)"],
  ["channel", "매체/채널"], ["membership", "회원 구분"],
] as const;
const pageSize = 100;

export function FieldMcnRoster({ rows }: { rows: FieldMcnRow[] }) {
  const [page, setPage] = useState(0);
  const channels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const channel = row.channel || "미기재";
      counts.set(channel, (counts.get(channel) ?? 0) + 1);
    }
    return [...counts].sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b, "ko"));
  }, [rows]);
  const pageCount = Math.ceil(rows.length / pageSize);
  const current = Math.min(page, Math.max(0, pageCount - 1));
  return <section className="space-y-4">
    <section aria-labelledby="field-mcn-channel-summary" className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="field-mcn-channel-summary" className="text-lg font-semibold">매체/채널별 신청 인원</h2>
        <span className="text-sm tabular-nums text-muted-foreground">전체 {rows.length.toLocaleString("ko-KR")}명</span>
      </div>
      {channels.length > 0 && <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {channels.map(([channel, count]) => <div key={channel} className="flex items-baseline justify-between gap-3 rounded-md bg-muted/50 px-3 py-2 text-sm">
          <dt className="min-w-0 break-words">{channel}</dt>
          <dd className="shrink-0 font-semibold tabular-nums">{count.toLocaleString("ko-KR")}명</dd>
        </div>)}
      </dl>}
    </section>
    <div className="rounded-lg border"><Table>
      <TableHeader><TableRow>{columns.map(([key, label]) => <TableHead key={key}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>
        {rows.slice(current * pageSize, (current + 1) * pageSize).map((row, index) =>
          <TableRow key={index}>{columns.map(([key]) => <TableCell key={key}>{row[key] || "미기재"}</TableCell>)}</TableRow>)}
        {!rows.length && <TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
          현장속으로 신청자가 없습니다.
        </TableCell></TableRow>}
      </TableBody>
    </Table></div>
    {pageCount > 1 && <div className="flex items-center justify-end gap-3">
      <Button variant="outline" disabled={!current} onClick={() => setPage(current - 1)}>이전</Button>
      <span>{(current + 1).toLocaleString("ko-KR")} / {pageCount.toLocaleString("ko-KR")}</span>
      <Button variant="outline" disabled={current + 1 >= pageCount} onClick={() => setPage(current + 1)}>다음</Button>
    </div>}
  </section>;
}
