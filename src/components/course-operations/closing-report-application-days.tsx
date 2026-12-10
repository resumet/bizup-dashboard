import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getWebinarDayDifference } from "@/lib/course-operations/webinar-proximity";

const webinarDayMarkers = [
  { label: "웨비나 당일", color: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200" },
  { label: "웨비나 전일", color: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
] as const;

export function ClosingReportApplicationDays({ days, webinarAt }: {
  days: readonly { day: string; count: number }[];
  webinarAt: string | null;
}) {
  return (
    <Table aria-label="무료강의 신청일별 유료 결제자 수">
      <TableHeader>
        <TableRow>
          <TableHead scope="col" className="w-16">순위</TableHead>
          <TableHead scope="col">무료강의 신청일 (한국 시간)</TableHead>
          <TableHead scope="col" className="text-right">유료 결제자 수</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {days.map(({ day, count }, index) => {
          const offset = webinarAt ? getWebinarDayDifference(webinarAt, day) : null;
          const marker = offset === 0 || offset === 1 ? webinarDayMarkers[offset] : undefined;
          return (
            <TableRow key={day}>
              <TableCell className="tabular-nums">{(index + 1).toLocaleString("ko-KR")}위</TableCell>
              <TableCell>
                {marker ? (
                  <span className={`inline-flex flex-wrap items-center gap-x-2 rounded px-2 py-1 ${marker.color}`}>
                    <time dateTime={day}>{day}</time>
                    <span className="text-xs font-medium">{marker.label}</span>
                  </span>
                ) : <time dateTime={day}>{day}</time>}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">{count.toLocaleString("ko-KR")}명</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
