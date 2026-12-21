"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { attendanceCells, attendanceHeaders, attendanceSections, attendanceShare,
  type AttendancePerson, type AttendanceReport, type AttendanceSection } from "@/lib/course-attendance/model";

const count = (value: number) => value.toLocaleString("ko-KR");
const pageSize = 10;
const columnWidths = [9, 13, 20, 24, 11, 11, 6, 6];

function AttendanceList({ section, title, unavailable }: {
  section: AttendanceSection; title: string; unavailable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const { rows, base, total, key } = section;
  const pages = Math.ceil(rows.length / pageSize);
  const page = Math.max(0, Math.min(index, pages - 1));
  const label = (key === "first" || key === "second" ? "" : key + ". ") + section.title;
  const headers = unavailable ? attendanceHeaders.slice(0, 6) : attendanceHeaders;
  const cells = (row: AttendancePerson) => attendanceCells(row).slice(0, headers.length);
  async function download() {
    setBusy(true);
    try {
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      const name = title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
      await writeXlsxFile([headers.map(value => ({ value, fontWeight: "bold" as const })), ...rows.map(cells)],
        { sheet: "출석부", stickyRowsCount: 1, columns: [18, 20, 36, 48, 26, 26, 14, 14].slice(0, headers.length).map(width => ({ width })) })
        .toFile(name + "_" + label + ".xlsx");
    } catch { toast("엑셀 파일을 만들지 못했습니다.", { tone: "error" }); }
    finally { setBusy(false); }
  }
  return <section className="overflow-hidden rounded-xl border bg-card">
    <div className="flex items-center gap-2 px-3 py-2 sm:px-4">
      <button className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm" aria-expanded={open}
        aria-controls={"attendance-" + key} onClick={() => setOpen(!open)}>
        <ChevronDown size={16} className={"shrink-0 transition-transform " + (open ? "rotate-180" : "")} />
        <span className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <span className="font-medium">{label}</span>
          <span className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <strong>{count(rows.length)}명</strong>
            <span className="text-xs text-muted-foreground">{base} {count(total)}명 중</span>
            <strong className="text-blue-700 sm:w-16 sm:text-right">{attendanceShare(rows.length, total)}</strong>
          </span>
        </span>
      </button>
      <Button size="sm" variant="outline" className="sm:ml-3" disabled={busy} onClick={download}
        aria-label={label + " 엑셀 다운로드"}><Download />엑셀</Button>
    </div>
    <div id={"attendance-" + key} hidden={!open}>
      {open && (rows.length ? <>
        <div className="@container">
          <table className="block w-full table-fixed text-left text-sm @min-[64rem]:table">
            <colgroup className="hidden @min-[64rem]:table-column-group">
              {headers.map((header, i) => <col key={header} style={{ width: columnWidths[i] + "%" }} />)}
            </colgroup>
            <thead className="hidden border-t bg-muted @min-[64rem]:table-header-group">
              <tr>{headers.map(h => <th key={h} scope="col" className="px-2 py-2 font-medium break-keep">{h}</th>)}</tr>
            </thead>
            <tbody className="block @min-[64rem]:table-row-group">
              {rows.slice(page * pageSize, (page + 1) * pageSize).map((row, i) =>
                <tr key={i} className="grid gap-1 border-t p-3 @min-[36rem]:grid-cols-2 @min-[64rem]:table-row">
                  {cells(row).map((value, j) =>
                    <td key={headers[j]} className="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] gap-2 [overflow-wrap:anywhere] @min-[64rem]:table-cell @min-[64rem]:px-2 @min-[64rem]:py-2">
                      <span className="text-xs text-muted-foreground @min-[64rem]:hidden">{headers[j]}</span>
                      <span>{value || "—"}</span>
                    </td>)}
                </tr>)}
            </tbody>
          </table>
        </div>
        {pages > 1 && <div className="flex items-center justify-center gap-3 border-t p-2 text-sm">
          <Button size="xs" variant="outline" disabled={!page} onClick={() => setIndex(page - 1)}>이전</Button>
          {count(page + 1)} / {count(pages)}
          <Button size="xs" variant="outline" disabled={page + 1 >= pages} onClick={() => setIndex(page + 1)}>다음</Button>
        </div>}
      </> : <p className="border-t p-5 text-center text-sm text-muted-foreground">해당하는 사람이 없습니다.</p>)}
    </div>
  </section>;
}

export function AttendanceLists({ report, title, courseId, unavailable }: {
  report: AttendanceReport; title: string; courseId: string; unavailable: boolean;
}) {
  const sections = useMemo(() => attendanceSections(report), [report]);
  const render = (section: AttendanceSection) =>
    <AttendanceList key={section.key} section={section} title={title} unavailable={unavailable} />;
  return <>
    <div className="space-y-2">{sections.slice(0, 2).map(render)}</div>
    {!unavailable && <>
      <h2 className="text-lg font-semibold">신청·출석·결제 비교</h2>
      {!report.hasRoster && <p className="text-sm text-amber-800">
        저장된 무료 신청자 명단이 없어 신청자를 0명으로 계산했습니다. <Link className="underline"
          href={"/services/course-operations/" + courseId + "/free-students"}>무료수강생 명단 가져오기</Link>
      </p>}
      {report.excluded > 0 && <p className="text-sm text-amber-800">연락처가 없거나 중복으로 식별할 수 없는 {count(report.excluded)}건은 비교에서 제외했습니다.</p>}
      <div className="space-y-2">{sections.slice(2, 8).map(render)}</div>
      <h2 className="text-lg font-semibold">출석 유형별 결제 현황</h2>
      <div className="space-y-2">{sections.slice(8).map(render)}</div>
    </>}
  </>;
}
