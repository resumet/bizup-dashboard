"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWebinarDate } from "@/lib/course-operations/webinar-proximity";
import { formatMetric, formatPeakDuration, groupWebinarsByStart, ratio, ratioDefinitions, summarizeWebinars, webinarFields, type WebinarCourse } from "@/lib/course-webinars/metrics";

const metricHeadings = {
  group_chat_count: ["최종 단톡", "인원 (명)"], communication_count: ["소통방", "인원 (명)"],
  live_start_count: ["라이브", "시작 (명)"], live_peak_count: ["라이브", "최대 (명)"],
  hours_to_peak: ["최대 도달", "시간"], live_end_count: ["라이브", "종료 (명)"],
  ad_spend: ["광고비", "(원)"], payment_count: ["결제", "건수 (건)"], revenue: ["총 매출", "(원)"],
} as const;
const ratioHeadings = {
  chatToLive: ["단톡 → (%)", "라이브 최대"], liveToPayment: ["라이브 최대", "→ 결제 (%)"],
  chatToPayment: ["단톡 →", "결제 (%)"], roas: ["ROAS", "(%)"],
} as const;
const headClass = "h-auto px-1 py-3 text-center text-[11px] leading-5 whitespace-normal 2xl:text-xs";
const metricCellClass = "flex min-w-0 flex-col gap-1 px-3 py-2 whitespace-normal [overflow-wrap:anywhere] xl:table-cell xl:px-1 xl:text-right xl:tabular-nums";

function TwoLineHeading({ lines }: { lines: readonly [string, string] }) {
  return <>{lines.map((line, index) => <span key={index} className="block whitespace-nowrap">{line}</span>)}</>;
}

export function WebinarDashboard() {
  const [courses, setCourses] = useState<WebinarCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/course-webinars", { cache: "no-store", signal: controller.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "웨비나 실적을 불러오지 못했습니다.");
      setCourses(body.items); setError("");
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  const summary = useMemo(() => summarizeWebinars(courses), [courses]);
  const groups = useMemo(() => groupWebinarsByStart(courses, Date.now()), [courses]);
  return <section className="mt-10 min-w-0" aria-label="웨비나 정보/결과">
    <Card>
      <CardHeader>
        <div className="flex justify-end"><Button size="sm" disabled={loading} onClick={() => { setLoading(true); setReload(value => value + 1); }}>실적 새로고침</Button></div>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {loading && <p role="status" className="text-sm text-muted-foreground">웨비나 실적을 불러오는 중입니다.</p>}
        {!loading && !error && <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-xl border p-4">
              {([['ad_spend', '총 광고비', '원'], ['payment_count', '총 결제', '건'], ['revenue', '총 매출', '원']] as const).map(([key, label, unit]) => <div key={key} className="border-b py-2 first:pt-0 last:border-b-0 last:pb-0"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-all text-lg font-semibold">{formatMetric(summary.totals[key], unit)}</p></div>)}
            </div>
            {summary.ratios.map(item => <div key={item.key} className="rounded-xl border p-4"><p className="text-sm font-medium">{item.label}</p><p className="my-2 text-2xl font-semibold text-primary">{formatMetric(item.value, "%")}</p><p className="text-xs leading-5 text-muted-foreground">{item.formula}<br />두 값이 모두 입력된 {item.count.toLocaleString("ko-KR")}개 강의 합산</p></div>)}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">—는 미입력 또는 분모 0입니다. 모든 라이브 전환율은 최대 인원을 기준으로 계산합니다. 구매 전환율은 결제 건수 기준이며 고유 구매자 비율과 다를 수 있습니다. 소통방 인원은 단톡방에 합산하지 않습니다. 최대 도달 시간은 라이브 시작부터의 경과 시간입니다.</p>
          <WebinarList title="진행 웨비나" courses={groups.held} />
          <WebinarList title="미진행 웨비나" courses={groups.pending} />
        </>}
      </CardContent>
    </Card>
  </section>;
}

function WebinarList({ title, courses }: { title: string; courses: WebinarCourse[] }) {
  const [page, setPage] = useState(0);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(courses.length / 20) - 1));
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">{title}</h2>
    <div className="w-full min-w-0 xl:rounded-lg xl:border" role="region" aria-label={title}>
      <table className="block w-full table-fixed text-sm xl:table xl:text-xs 2xl:text-sm">
        <colgroup className="hidden xl:table-column-group">
          <col style={{ width: "18%" }} /><col style={{ width: "7%" }} />
          {webinarFields.map(field => <col key={field.key} style={{ width: field.key === "ad_spend" || field.key === "revenue" ? "8%" : "5%" }} />)}
          {ratioDefinitions.map(definition => <col key={definition.key} style={{ width: "6%" }} />)}
        </colgroup>
        <TableHeader className="sr-only xl:not-sr-only xl:table-header-group"><TableRow>
          <TableHead scope="col" className={headClass}><TwoLineHeading lines={["강의", "강사"]} /></TableHead>
          <TableHead scope="col" className={headClass}><TwoLineHeading lines={["웨비나", "일자"]} /></TableHead>
          {webinarFields.map(field => <TableHead scope="col" key={field.key} className={headClass} aria-label={`${field.label} (${field.unit})`}><TwoLineHeading lines={metricHeadings[field.key]} /></TableHead>)}
          {ratioDefinitions.map(definition => <TableHead scope="col" key={definition.key} className={headClass} aria-label={`${definition.label} (%)`}><TwoLineHeading lines={ratioHeadings[definition.key]} /></TableHead>)}
        </TableRow></TableHeader>
        <TableBody className="grid gap-4 xl:table-row-group">
          {courses.slice(currentPage * 20, currentPage * 20 + 20).map(course => <TableRow key={course.id} className="grid grid-cols-2 rounded-lg border pb-2 sm:grid-cols-3 xl:table-row xl:rounded-none xl:border-x-0 xl:border-t-0 xl:pb-0">
            <TableCell className="col-span-full min-w-0 whitespace-normal [overflow-wrap:anywhere] xl:px-2"><Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/services/course-webinars/${course.id}`}>{course.name}</Link><p className="mt-1 text-xs text-muted-foreground">{course.instructor_name}{!course.metrics || webinarFields.every(({ key }) => course.metrics![key] === null) ? " · 미입력" : ""}</p></TableCell>
            <TableCell className="col-span-full px-3 text-xs whitespace-normal xl:px-1 xl:text-center"><span className="mr-2 text-muted-foreground xl:hidden" aria-hidden="true">웨비나 일자</span><time dateTime={course.free_webinar_at} className="[overflow-wrap:anywhere]">{formatWebinarDate(course.free_webinar_at)}</time></TableCell>
            {webinarFields.map(field => <TableCell key={field.key} className={metricCellClass}><span className="text-xs text-muted-foreground xl:hidden" aria-hidden="true">{field.label} ({field.unit})</span>{field.key === "hours_to_peak" ? formatPeakDuration(course.metrics?.hours_to_peak) || "—" : formatMetric(course.metrics?.[field.key])}</TableCell>)}
            {ratioDefinitions.map(definition => <TableCell key={definition.key} className={metricCellClass}><span className="text-xs text-muted-foreground xl:hidden" aria-hidden="true">{definition.label}</span>{formatMetric(ratio(course.metrics?.[definition.numerator] ?? null, course.metrics?.[definition.denominator] ?? null), "%")}</TableCell>)}
          </TableRow>)}
          {!courses.length && <TableRow className="block xl:table-row"><TableCell colSpan={15} className="block h-auto py-10 text-center whitespace-normal text-muted-foreground xl:table-cell">해당하는 강의가 없습니다.</TableCell></TableRow>}
        </TableBody>
      </table>
    </div>
    {courses.length > 20 && <div className="flex items-center justify-end gap-3"><Button variant="outline" size="sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>이전</Button><span className="text-sm">{currentPage + 1} / {Math.ceil(courses.length / 20)}</span><Button variant="outline" size="sm" disabled={(currentPage + 1) * 20 >= courses.length} onClick={() => setPage(currentPage + 1)}>다음</Button></div>}
  </section>;
}
