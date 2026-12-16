"use client";

import { useState } from "react";
import { Slider } from "radix-ui";
import { calendarDays, campaignPeriods, firstPayerMetrics } from "@/lib/course-operations/closing-report-daily";
import type { CourseClosingReportData } from "@/lib/course-operations/closing-report-server";

const milestones = [
  { days: 21, line: "bg-violet-600", text: "text-violet-700 dark:text-violet-300" },
  { days: 14, line: "bg-blue-600", text: "text-blue-700 dark:text-blue-300" },
  { days: 7, line: "bg-amber-600", text: "text-amber-700 dark:text-amber-300" },
];

const number = new Intl.NumberFormat("ko-KR");
const share = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 2 });

function channelSpend(channel: string, meta: number, google: number) {
  if (channel === "메타") return meta;
  if (channel === "구글") return google;
  return 0;
}

function AdCells({ cost, revenue, breakdown }: { cost: number; revenue: number; breakdown?: { meta: number; google: number } }) {
  return <>
    <td className="px-3">{cost > 0 ? number.format(cost) + "원" : ""}
      {breakdown && <div className="text-xs font-normal text-muted-foreground">
        <div>메타 {number.format(breakdown.meta)}원</div><div>구글 {number.format(breakdown.google)}원</div>
      </div>}
    </td>
    <td className="px-3">{cost > 0 ? share.format(revenue / cost) : ""}</td>
  </>;
}

function paidRevenue(channels?: ReadonlyMap<string, { revenue: number }>) {
  return (channels?.get("메타")?.revenue ?? 0) + (channels?.get("구글")?.revenue ?? 0);
}

function relativeDay(day: string, reference: string) {
  const offset = (Date.parse(day) - Date.parse(reference)) / 86_400_000;
  if (offset === 0) return "당일";
  return `${number.format(Math.abs(offset))}일 ${offset < 0 ? "전" : "후"}`;
}

function webinarOffsetLabel(day: string | undefined, webinarDay: string) {
  if (!day || !webinarDay) return null;
  const offset = (Date.parse(day) - Date.parse(webinarDay)) / 86_400_000;
  return offset === 0 ? "D-Day" : `D${offset > 0 ? "+" : ""}${offset}`;
}

const card = "min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5";
const dailyTitle = "일별 광고비 및 UTM별 신청·결제 결과";
const periodTitle = "광고 기간별 합계";

type DailyTableProps = Pick<CourseClosingReportData, "ads" | "adsFailed" | "dailyChannels" | "liveDay" | "totalRevenue"> & { webinarDay: string; headingAs?: "h2" | "h3" };

export function ClosingReportDailyTable({ ads, adsFailed, dailyChannels, liveDay, totalRevenue, webinarDay, headingAs: Heading = "h2" }: DailyTableProps) {
  const [hideZero, setHideZero] = useState(true);
  const [selectedDay, setSelectedDay] = useState(14);
  const metrics = firstPayerMetrics(dailyChannels, webinarDay, ads);
  if (!ads || !metrics) {
    const message = <p className="text-sm text-muted-foreground">{adsFailed ? "광고 성과 데이터를 불러오지 못했습니다." : "이 강의에 연결된 광고 시작일이 없습니다."}</p>;
    return <>
      <section className={card}><Heading className="text-lg font-semibold">{dailyTitle}</Heading>{message}</section>
      <section className={card}><Heading className="text-lg font-semibold">{periodTitle}</Heading>
        <p className="text-sm font-medium">첫 결제자 신청일: 구할 수 없음</p>{message}</section>
    </>;
  }
  const firstDay = metrics.firstDay;
  const firstDayLabel = webinarOffsetLabel(firstDay, webinarDay);
  const periodHeading = <div className="flex flex-wrap items-center gap-2">
    <Heading className="text-lg font-semibold">{periodTitle}</Heading>
    {firstDayLabel && <span title={firstDay} className="rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white">
      첫 결제자 신청일 {firstDayLabel}
    </span>}
  </div>;
  const firstCosts = <dl className="grid gap-3 sm:grid-cols-2">
    {([["메타", metrics.meta], ["구글", metrics.google]] as const).map(([channel, metric]) => <div key={channel} className="rounded-lg border p-3">
      <dt className="text-sm">{channel} 첫 결제자 신청일까지 누적 광고비</dt>
      <dd className="mt-1 font-semibold">{metric.cost === null ? "—" : number.format(metric.cost) + "원"}
        <span className="ml-2 text-xs font-normal text-muted-foreground">{metric.day ?? "확인된 신청일 없음"}</span>
      </dd>
    </div>)}
  </dl>;
  const spend = new Map(ads.rows.map(row => [row.metric_date, row]));
  const end = [ads.start, liveDay ?? "", ...spend.keys(), ...dailyChannels.keys()].sort().at(-1)!;
  const days = calendarDays(ads.start, end);
  if (dailyChannels.has("")) days.push("");
  const totalsByDay = new Map(days.map(day => {
    const totals = { applicants: 0, payers: 0, revenue: 0 };
    for (const counts of dailyChannels.get(day)?.values() ?? []) {
      totals.applicants += counts.applicants;
      totals.payers += counts.payers;
      totals.revenue += counts.revenue;
    }
    return [day, totals] as const;
  }));
  const peak = days.reduce((max, day) => day ? Math.max(max, totalsByDay.get(day)!.payers) : max, 0);
  const isVisible = (revenue: number) => !hideZero || totalRevenue <= 0 || share.format(revenue / totalRevenue) !== share.format(0);
  const visibleDays = days.filter(day => isVisible(totalsByDay.get(day)!.revenue));
  const periodEnd = webinarDay ? new Date(Date.parse(webinarDay) + 86_400_000).toISOString().slice(0, 10) : end;
  const dates = calendarDays(ads.start, periodEnd);
  const maxSplit = Math.max(1, dates.length - 1);
  const splitDay = Math.min(selectedDay, maxSplit);
  const selectedDate = dates[splitDay - 1];
  const dayChip = webinarOffsetLabel(selectedDate, webinarDay);
  const periods = campaignPeriods(dates, splitDay, dailyChannels, spend);
  return <>
    <section className={card}>
    <Heading className="text-lg font-semibold">{dailyTitle}</Heading>
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" checked={hideZero} onChange={event => setHideZero(event.target.checked)} />
      0% 값 보기 제외
    </label>
    <div className="overflow-x-auto">
    <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
      <caption className="caption-bottom pt-2 text-left text-xs text-muted-foreground">
        결제자와 결제금액은 최초 무료 신청일 기준입니다. 노란색은 웨비나 당일, 연녹색은 결제자가 가장 많은 신청일입니다. 기여율은 해당 행의 결제금액을 강의 전체 결제금액으로 나눈 값입니다. 합계 ROAS는 메타·구글 결제금액 합계를 두 매체의 광고비 합계로 나눈 값입니다.
      </caption>
      <thead className="border-b bg-muted"><tr>
        {["무료 신청일", "유입경로 · 매체", "광고비", "ROAS", "무료 신청자", "결제자", "결제금액", "전체 매출 기여율"].map(label =>
          <th scope="col" key={label} className="px-3 py-2">{label}</th>)}
      </tr></thead>
      {visibleDays.map(day => {
        const channels = dailyChannels.get(day);
        const platforms = ["메타", "구글"];
        const labels = [...platforms, ...Array.from(channels?.keys() ?? []).filter(label => !platforms.includes(label)).sort((a, b) => a.localeCompare(b, "ko"))]
          .filter(label => isVisible(channels?.get(label)?.revenue ?? 0));
        const costs = spend.get(day);
        const meta = Number(costs?.meta_spend ?? 0);
        const google = Number(costs?.google_spend ?? 0);
        const total = totalsByDay.get(day)!;
        const isPeak = Boolean(day) && peak > 0 && total.payers === peak;
        const isWebinar = Boolean(day) && day === webinarDay;
        const background = isWebinar ? "bg-yellow-100 dark:bg-yellow-950" : isPeak ? "bg-green-100 dark:bg-green-950" : "";
        const dayCells = <>
                <th rowSpan={labels.length + 1} scope="rowgroup" className="px-3 py-2 align-top">
                  {day || "신청일 미확인"}
                  {day && <div className="mt-1 space-y-0.5 text-xs font-normal text-muted-foreground">
                    {webinarDay && <div>웨비나 {relativeDay(day, webinarDay)}</div>}
                    <div>광고 시작 {relativeDay(day, ads.start)}</div>
                  </div>}
                </th>
        </>;
        return <tbody key={day} className={`border-b ${background}`}>
          {labels.map((label, index) => {
            const counts = channels?.get(label);
            const revenue = counts?.revenue ?? 0;
            return <tr key={label} className="hover:bg-muted/40">
              {index === 0 && dayCells}
              <th scope="row" className="px-3 py-1.5 font-medium">{label}</th>
              <AdCells cost={channelSpend(label, meta, google)} revenue={revenue} />
              <td className="px-3">{number.format(counts?.applicants ?? 0)}명</td>
              <td className="px-3">{number.format(counts?.payers ?? 0)}명</td>
              <td className="px-3">{number.format(revenue)}원</td>
              <td className="px-3">{totalRevenue > 0 ? share.format(revenue / totalRevenue) : "—"}</td>
            </tr>;
          })}
          <tr className={`border-t font-semibold ${isPeak ? "bg-green-100 dark:bg-green-950" : ""}`}>
            {!labels.length && dayCells}
            <th scope="row" className="px-3 py-2">일 합계</th>
            <AdCells cost={meta + google} revenue={paidRevenue(channels)} />
            <td className="px-3">{number.format(total.applicants)}명</td>
            <td className="px-3">{number.format(total.payers)}명</td>
            <td className="px-3">{number.format(total.revenue)}원</td>
            <td className="px-3">{totalRevenue > 0 ? share.format(total.revenue / totalRevenue) : "—"}</td>
          </tr>
        </tbody>;
      })}
      {!visibleDays.length && <tbody><tr><td className="p-4 text-center" colSpan={8}>표시할 일별 결과가 없습니다.</td></tr></tbody>}
    </table>
    </div>
    </section>
    <section className={card}>
      {periodHeading}
      {firstCosts}
    <div className="space-y-2">
      {dates.length > 1 && <div className="max-w-xl space-y-1 text-sm">
        <span>첫 구간 종료일 <strong>{dates[splitDay - 1]}</strong> · 광고 {number.format(splitDay)}일차</span>
        <div className="pt-7">
          <Slider.Root min={1} max={maxSplit} step={1} disabled={maxSplit === 1} value={[splitDay]}
            onValueChange={([day]) => setSelectedDay(day)}
            className="relative flex h-9 w-full touch-none select-none items-center">
            <Slider.Track className="relative h-2 w-full rounded-full bg-muted-foreground/30">
              <Slider.Range className="absolute h-full rounded-full bg-primary" />
            </Slider.Track>
            <Slider.Thumb aria-label="첫 구간 종료일" aria-valuetext={[selectedDate, dayChip].filter(Boolean).join(" · ")}
              className="relative block size-5 cursor-grab rounded-full border-2 border-primary bg-background shadow-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing">
              {dayChip && <span aria-hidden="true" className="pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">{dayChip}</span>}
            </Slider.Thumb>
          </Slider.Root>
        </div>
        <div className="relative mx-2.5 h-6">
          {milestones.map(marker => {
            if (!webinarDay) return null;
            const date = new Date(Date.parse(webinarDay) - marker.days * 86_400_000).toISOString().slice(0, 10);
            const index = dates.indexOf(date);
            if (index < 0 || index >= maxSplit) return null;
            return <button type="button" key={marker.days}
              aria-label={`웨비나 ${marker.days}일 전 · ${date}`} title={date}
              className={`absolute top-0 flex -translate-x-1/2 flex-col items-center whitespace-nowrap text-xs font-semibold ${marker.text}`}
              style={{ left: `${index / Math.max(1, maxSplit - 1) * 100}%` }}
              onClick={() => setSelectedDay(index + 1)}>
              <span aria-hidden="true" className={`h-2 w-0.5 ${marker.line}`} />D-{marker.days}
            </button>;
          })}
        </div>
      </div>}
    </div>
    <div className="overflow-x-auto">
      <table aria-label="광고 기간별 합계" className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <thead className="border-b bg-muted"><tr>
          {["집계 기간", "유입경로 · 매체", "광고비", "ROAS", "무료 신청자", "결제자", "결제금액", "전체 매출 기여율"].map(label =>
            <th key={label} scope="col" className="px-3 py-2">{label}</th>)}
        </tr></thead>
        {periods.map((period, index) => {
          const channels = new Map(period.channels);
          for (const platform of ["메타", "구글"]) {
            if (!channels.has(platform) && channelSpend(platform, period.meta, period.google) > 0) {
              channels.set(platform, { applicants: 0, payers: 0, revenue: 0 });
            }
          }
          const visibleChannels = Array.from(channels).filter(([, counts]) => isVisible(counts.revenue))
            .sort(([a], [b]) => a.localeCompare(b, "ko"));
          return <tbody key={index} className="border-b">
            <tr className="font-semibold">
              <th rowSpan={visibleChannels.length + 1} scope="rowgroup" className="px-3 py-2 text-left align-top">
                {index + 1}구간<div className="text-xs font-normal text-muted-foreground">{period.start} ~ {period.end}</div>
                <div className="text-xs font-normal text-muted-foreground">총 {number.format(period.dayCount)}일</div>
              </th>
              <th scope="row" className="px-3 py-2">구간 합계</th>
              <AdCells cost={period.meta + period.google} revenue={paidRevenue(period.channels)} breakdown={period.hasSpend ? period : undefined} />
              <td className="px-3">{number.format(period.applicants)}명</td>
              <td className="px-3">{number.format(period.payers)}명</td>
              <td className="px-3">{number.format(period.revenue)}원</td>
              <td className="px-3">{totalRevenue > 0 ? share.format(period.revenue / totalRevenue) : "—"}</td>
            </tr>
            {visibleChannels.map(([channel, counts]) => <tr key={channel}>
              <th scope="row" className="px-3 py-1 font-normal">{channel}</th>
              <AdCells cost={channelSpend(channel, period.meta, period.google)} revenue={counts.revenue} />
              <td className="px-3">{number.format(counts.applicants)}명</td>
              <td className="px-3">{number.format(counts.payers)}명</td>
              <td className="px-3">{number.format(counts.revenue)}원</td>
              <td className="px-3">{totalRevenue > 0 ? share.format(counts.revenue / totalRevenue) : "—"}</td>
            </tr>)}
          </tbody>;
        })}
        {!periods.length && <tbody><tr><td colSpan={8} className="p-4 text-center">집계할 광고 기간이 없습니다.</td></tr></tbody>}
      </table>
    </div>
    </section>
  </>;
}
