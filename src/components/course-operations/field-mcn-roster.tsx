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
const selectStyle = "h-9 min-w-36 rounded-md border border-input bg-background px-3 text-sm";

export function FieldMcnRoster({ rows }: { rows: FieldMcnRow[] }) {
  const [channel, setChannel] = useState("");
  const [membership, setMembership] = useState("");
  const [page, setPage] = useState(0);
  const channels = useMemo(() => [...new Set(rows.map(row => row.channel))].sort((a, b) => a.localeCompare(b, "ko")), [rows]);
  const filtered = useMemo(() => rows.filter(row =>
    (!channel || `channel:${row.channel}` === channel) && (!membership || row.membership === membership)
  ), [rows, channel, membership]);
  const pageCount = Math.ceil(filtered.length / pageSize);
  const current = Math.min(page, Math.max(0, pageCount - 1));
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end gap-4">
      <label className="grid gap-1.5 text-sm font-medium">매체/채널
        <select className={selectStyle} value={channel} onChange={event => { setChannel(event.target.value); setPage(0); }}>
          <option value="">전체 매체/채널</option>
          {channels.map(value => <option key={value} value={`channel:${value}`}>{value || "미기재"}</option>)}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">회원 구분
        <select className={selectStyle} value={membership} onChange={event => { setMembership(event.target.value); setPage(0); }}>
          <option value="">전체 회원</option>
          {["신규회원", "기존회원", "미확인"].map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
    </div>
    <p className="text-sm text-muted-foreground" role="status">전체 {rows.length.toLocaleString("ko-KR")}명 · 필터 결과 {filtered.length.toLocaleString("ko-KR")}명</p>
    <div className="rounded-lg border"><Table>
      <TableHeader><TableRow>{columns.map(([key, label]) => <TableHead key={key}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>
        {filtered.slice(current * pageSize, (current + 1) * pageSize).map((row, index) =>
          <TableRow key={index}>{columns.map(([key]) => <TableCell key={key}>{row[key] || "미기재"}</TableCell>)}</TableRow>)}
        {!filtered.length && <TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
          {rows.length ? "조건에 맞는 신청자가 없습니다." : "현장속으로 신청자가 없습니다."}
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
