"use client";

import { useState } from "react";
import { calendarDays, campaignPeriods } from "@/lib/course-operations/closing-report-daily";
import type { CourseClosingReportData } from "@/lib/course-operations/closing-report-server";

const number = new Intl.NumberFormat("ko-KR");
const share = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 2 });

function relativeDay(day: string, reference: string) {
  const offset = (Date.parse(day) - Date.parse(reference)) / 86_400_000;
  if (offset === 0) return "당일";
  return `${number.format(Math.abs(offset))}일 ${offset < 0 ? "전" : "후"}`;
}

type DailyTableProps = Pick<CourseClosingReportData, "ads" | "adsFailed" | "dailyChannels" | "liveDay" | "totalRevenue"> & { webinarDay: string };

export function ClosingReportDailyTable({ ads, adsFailed, dailyChannels, liveDay, totalRevenue, webinarDay }: DailyTableProps) {
  const [hideZero, setHideZero] = useState(true);
  const [selectedDay, setSelectedDay] = useState(14);
  if (!ads) return <p className="text-sm text-muted-foreground">
    {adsFailed ? "광고 성과 데이터를 불러오지 못했습니다." : "이 강의에 연결된 광고 시작일이 없습니다."}
  </p>;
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
  const periods = campaignPeriods(dates, splitDay, dailyChannels, spend);
  return <>
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" checked={hideZero} onChange={event => setHideZero(event.target.checked)} />
      0% 값 보기 제외
    </label>
    <div className="overflow-x-auto">
    <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
      <caption className="caption-bottom pt-2 text-left text-xs text-muted-foreground">
        결제자와 결제금액은 최초 무료 신청일 기준입니다. 노란색은 웨비나 당일, 연녹색은 결제자가 가장 많은 신청일입니다. 기여율은 해당 행의 결제금액을 강의 전체 결제금액으로 나눈 값입니다. 광고비가 기록되지 않은 날은 —로 표시합니다.
      </caption>
      <thead className="border-b bg-muted"><tr>
        {["무료 신청일", "메타 광고비", "구글 광고비", "유입경로 · 매체", "무료 신청자", "결제자", "결제금액", "전체 매출 기여율"].map(label =>
          <th scope="col" key={label} className="px-3 py-2">{label}</th>)}
      </tr></thead>
      {visibleDays.map(day => {
        const channels = dailyChannels.get(day);
        const platforms = ["메타", "구글"];
        const labels = [...platforms, ...Array.from(channels?.keys() ?? []).filter(label => !platforms.includes(label)).sort((a, b) => a.localeCompare(b, "ko"))]
          .filter(label => isVisible(channels?.get(label)?.revenue ?? 0));
        const costs = spend.get(day);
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
                <td rowSpan={labels.length + 1} className="px-3 py-2 align-top">{costs ? number.format(costs.meta_spend) + "원" : "—"}</td>
                <td rowSpan={labels.length + 1} className="px-3 py-2 align-top">{costs ? number.format(costs.google_spend) + "원" : "—"}</td>
        </>;
        return <tbody key={day} className={`border-b ${background}`}>
          {labels.map((label, index) => {
            const counts = channels?.get(label);
            const revenue = counts?.revenue ?? 0;
            return <tr key={label} className="hover:bg-muted/40">
              {index === 0 && dayCells}
              <th scope="row" className="px-3 py-1.5 font-medium">{label}</th>
              <td className="px-3">{number.format(counts?.applicants ?? 0)}명</td>
              <td className="px-3">{number.format(counts?.payers ?? 0)}명</td>
              <td className="px-3">{number.format(revenue)}원</td>
              <td className="px-3">{totalRevenue > 0 ? share.format(revenue / totalRevenue) : "—"}</td>
            </tr>;
          })}
          <tr className={`border-t font-semibold ${isPeak ? "bg-green-100 dark:bg-green-950" : ""}`}>
            {!labels.length && dayCells}
            <th scope="row" className="px-3 py-2">일 합계</th>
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
    <div className="space-y-2">
      <h4 className="text-base font-semibold">광고 기간별 합계</h4>
      {dates.length > 1 && <label className="block max-w-xl space-y-1 text-sm">
        <span>첫 구간 종료일 <strong>{dates[splitDay - 1]}</strong> · 광고 {number.format(splitDay)}일차</span>
        <input type="range" aria-label="첫 구간 종료일" aria-valuetext={dates[splitDay - 1]} min={1} max={maxSplit}
          value={splitDay} onChange={event => setSelectedDay(event.currentTarget.valueAsNumber)} className="block w-full accent-primary" />
      </label>}
    </div>
    <div className="overflow-x-auto">
      <table aria-label="광고 기간별 합계" className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <thead className="border-b bg-muted"><tr>
          {["집계 기간", "메타 광고비", "구글 광고비", "유입경로 · 매체", "무료 신청자", "결제자", "결제금액", "전체 매출 기여율"].map(label =>
            <th key={label} scope="col" className="px-3 py-2">{label}</th>)}
        </tr></thead>
        {periods.map((period, index) => {
          const channels = Array.from(period.channels).filter(([, counts]) => isVisible(counts.revenue))
            .sort(([a], [b]) => a.localeCompare(b, "ko"));
          return <tbody key={index} className="border-b">
            <tr className="font-semibold">
              <th rowSpan={channels.length + 1} scope="rowgroup" className="px-3 py-2 text-left align-top">
                {index + 1}구간<div className="text-xs font-normal text-muted-foreground">{period.start} ~ {period.end}</div>
              </th>
              <td rowSpan={channels.length + 1} className="px-3 py-2 align-top">{period.hasSpend ? number.format(period.meta) + "원" : "—"}</td>
              <td rowSpan={channels.length + 1} className="px-3 py-2 align-top">{period.hasSpend ? number.format(period.google) + "원" : "—"}</td>
              <th scope="row" className="px-3 py-2">구간 합계</th>
              <td className="px-3">{number.format(period.applicants)}명</td>
              <td className="px-3">{number.format(period.payers)}명</td>
              <td className="px-3">{number.format(period.revenue)}원</td>
              <td className="px-3">{totalRevenue > 0 ? share.format(period.revenue / totalRevenue) : "—"}</td>
            </tr>
            {channels.map(([channel, counts]) => <tr key={channel}>
              <th scope="row" className="px-3 py-1 font-normal">{channel}</th>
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
  </>;
}
