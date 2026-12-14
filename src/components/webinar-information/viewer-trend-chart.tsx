"use client";

import { useState } from "react";
import type { ViewerSample } from "@/lib/webinar-information/viewers";

const clock = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const stamp = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}시간 ${rest}분` : `${hours}시간`;
}

const expectedTimeFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

function formatExpectedTime(webinarStart: number, minutes: number) {
  const expectedAt = new Date(webinarStart + minutes * 60_000);
  const parts = expectedTimeFormat.formatToParts(expectedAt);
  const hour = parts.find(part => part.type === "hour")?.value ?? "";
  const minute = parts.find(part => part.type === "minute")?.value ?? "00";
  return minute === "00" ? `${Number(hour)}시` : `${Number(hour)}시 ${minute}분`;
}

export function ViewerTrendChart({ samples, peak, peakAt, expectedPeakMinutes, interval, webinarStart }: { samples: ViewerSample[]; peak: number | null; peakAt: string | null; expectedPeakMinutes: number | null; interval: number; webinarStart: number }) {
  const [selected, setSelected] = useState<string | null>(null);
  const active = samples.find(s => s.measured_at === selected);
  const first = Math.min(webinarStart, Date.parse(samples[0]?.scheduled_at ?? ""));
  const last = Math.max(webinarStart, Date.parse(samples.at(-1)?.scheduled_at ?? ""));
  const top = Math.max(1, peak ?? 0);
  const timeX = (time: number) => first === last ? 380 : 66 + (time - first) / (last - first) * 635;
  const x = (s: ViewerSample) => timeX(Date.parse(s.scheduled_at));
  const startX = timeX(webinarStart);
  const startLabel = `웨비나 시작 ${clock.format(webinarStart)}`;
  const y = (count: number) => 158 - count / top * 134;
  const ticks = [...new Set([0, Math.round(top / 2), top])];
  const labels = [...new Set([0, Math.floor((samples.length - 1) / 2), samples.length - 1])];

  return <figure className="mb-5 rounded-lg border p-4">
    <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
      <span className="text-sm font-medium">최대 동시 시청자 수</span>
      <span className="flex items-baseline gap-2">
        {peakAt && <span className="text-xs text-muted-foreground">{stamp.format(new Date(peakAt))}</span>}
        <strong className="text-lg tabular-nums">{peak === null ? "—" : `${peak.toLocaleString("ko-KR")}명`}</strong>
      </span>
    </figcaption>
    {expectedPeakMinutes !== null && <p className="mt-1 text-xs text-muted-foreground">통상 최고 시청자수 {formatExpectedTime(webinarStart, expectedPeakMinutes)} 도달 예상 (시작 후 약 {formatDuration(expectedPeakMinutes)}, 과거 기록 평균)</p>}
    {peak === null || !samples.length ? <div className="py-6 text-center text-sm text-muted-foreground"><p>{startLabel}</p><p>측정된 시청자 수가 없습니다.</p></div> : <>
      <svg viewBox="0 0 760 190" className="w-full" role="group" aria-label="시간대별 동시 시청자 수 그래프">
        {ticks.map(tick => <g key={tick}>
          <line x1="66" x2="701" y1={y(tick)} y2={y(tick)} stroke="currentColor" opacity=".12" />
          <text x="59" y={y(tick) + 4} textAnchor="end" className="fill-muted-foreground text-xs">{tick.toLocaleString("ko-KR")}명</text>
        </g>)}
        <g className="text-purple-700 dark:text-purple-300" pointerEvents="none">
          <text x={startX} y="15" textAnchor={startX > 600 ? "end" : "start"} fill="currentColor" className="text-sm font-semibold">{startLabel}</text>
          <line x1={startX} x2={startX} y1="21" y2="158" stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" />
        </g>
        {samples.map((s, i) => {
          if (s.viewers === null) return null;
          const prev = samples[i - 1];
          const connected = prev && prev.viewers !== null && Date.parse(s.scheduled_at) - Date.parse(prev.scheduled_at) <= interval;
          const label = `${stamp.format(new Date(s.measured_at))} · ${s.viewers.toLocaleString("ko-KR")}명`;
          return <g key={s.scheduled_at} className="text-blue-600">
            {connected && <line x1={x(prev)} y1={y(prev.viewers!)} x2={x(s)} y2={y(s.viewers)} stroke="currentColor" strokeWidth="2" />}
            <circle cx={x(s)} cy={y(s.viewers)} r={s.measured_at === selected ? 5 : 3.5} fill="currentColor" />
            <circle cx={x(s)} cy={y(s.viewers)} r="10" fill="transparent" tabIndex={0} aria-label={label}
              onPointerEnter={() => setSelected(s.measured_at)} onPointerLeave={() => setSelected(null)}
              onFocus={() => setSelected(s.measured_at)} onBlur={() => setSelected(null)} onClick={() => setSelected(s.measured_at)}>
              <title>{label}</title>
            </circle>
          </g>;
        })}
        {labels.map(i => <text key={i} x={x(samples[i])} y="181" textAnchor="middle" className="fill-muted-foreground text-xs">{clock.format(new Date(samples[i].scheduled_at))}</text>)}
      </svg>
      {active && <p className="text-center text-xs tabular-nums">{stamp.format(new Date(active.measured_at))} · {active.viewers?.toLocaleString("ko-KR")}명</p>}
    </>}
  </figure>;
}
