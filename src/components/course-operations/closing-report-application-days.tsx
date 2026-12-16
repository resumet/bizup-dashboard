"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ClosingDayPayer } from "@/lib/course-operations/closing-report";
import { Star } from "lucide-react";
import { closingReportChartDays, relativeApplicationDayLabel } from "@/lib/course-operations/closing-report-chart";

const dayStyles = {
  regular: { bar: "bg-slate-500 dark:bg-slate-400", label: "text-muted-foreground" },
  eve: { bar: "bg-amber-500", label: "font-semibold text-amber-800 dark:text-amber-300" },
  webinar: { bar: "bg-sky-600", label: "font-semibold text-sky-800 dark:text-sky-300" },
};

export function ClosingReportApplicationDays({ days, webinarAt, payersByDay }: {
  days: readonly { day: string; count: number }[];
  webinarAt: string | null;
  payersByDay: Record<string, ClosingDayPayer[]>;
}) {
  const tooltipId = useId();
  const [active, setActive] = useState<{ day: string; x: number; y: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const chartRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!pinned) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !chartRef.current?.contains(event.target) && !document.getElementById(tooltipId)?.contains(event.target)) close();
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [pinned, tooltipId]);
  function close() {
    setPinned(false);
    setActive(null);
  }
  const series = closingReportChartDays(days, webinarAt);
  if (!series) return <p className="text-sm text-muted-foreground">웨비나 날짜를 입력하면 신청일별 결제자 수를 확인할 수 있습니다.</p>;
  if (!series.length) return <p className="text-sm text-muted-foreground">웨비나 24일 전부터 2일 후까지 무료강의를 신청한 사람 중 유료 결제자가 없습니다.</p>;
  const maximum = series.reduce((largest, point) => Math.max(largest, point.count), 1);

  return (
    <figure ref={chartRef} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !document.getElementById(tooltipId)?.contains(event.relatedTarget)) close(); }}
      onKeyDown={event => { if (event.key === "Escape") close(); }} className="min-w-0" aria-label="무료강의 신청일별 유료 결제자 수">
      <div tabIndex={0} role="region" aria-label="일별 결제자 수 막대차트" className="overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
        <ol className="grid w-max auto-cols-max grid-flow-col pb-1 text-center text-xs tabular-nums">
          {series.map(({ day, offset, count, isPeak }) => {
            const style = offset === 0 ? dayStyles.webinar : offset === -1 ? dayStyles.eve : dayStyles.regular;
            const label = relativeApplicationDayLabel(offset);
            const people = `${count.toLocaleString("ko-KR")}명`;
            const relativeDay = offset === 0 ? "당일" : `${Math.abs(offset)}일 ${offset < 0 ? "전" : "후"}`;
            const detail = `${day}, 웨비나 ${relativeDay}, 유료 결제자 ${people}${isPeak ? ", 최다 결제" : ""}`;
            return (
              <li key={day} className="min-w-7">
                <button type="button" aria-label={detail} aria-describedby={active?.day === day ? tooltipId : undefined}
                  className={`block w-full rounded-sm focus-visible:outline-ring ${active?.day === day ? "bg-sky-200 text-black ring-1 ring-inset ring-sky-400" : ""}`}
                  onPointerMove={event => { if (!pinned && event.pointerType === "mouse") setActive({ day, x: event.clientX, y: event.clientY }); }}
                  onPointerLeave={() => { if (!pinned) setActive(null); }}
                  onFocus={event => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setActive({ day, x: rect.right, y: rect.top });
                  }}
                  onClick={event => {
                    if (pinned && active?.day === day) { close(); return; }
                    const rect = event.currentTarget.getBoundingClientRect();
                    setActive({ day, x: event.clientX || rect.right, y: event.clientY || rect.top });
                    setPinned(true);
                  }}>
                <span className="sr-only">{detail}</span>
                <div aria-hidden="true" className="flex h-40 flex-col items-center justify-end border-b border-border">
                  <div className="flex shrink-0 flex-col items-center gap-0.5 whitespace-nowrap px-px pb-0.5 text-[11px] leading-4 font-medium">
                    <span>{people}</span>
                    {isPeak && <Star className="size-3.5 fill-current text-red-600 dark:text-red-400" />}
                  </div>
                  <div className={`w-3.5 shrink-0 rounded-t-sm ${style.bar}`} style={{ height: `${count / maximum * 75}%` }} />
                </div>
                <time aria-hidden="true" dateTime={day} className={`mt-2 block whitespace-nowrap ${style.label}`}>{label}</time>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {active && createPortal(
        <div id={tooltipId} role="tooltip" tabIndex={pinned ? 0 : undefined}
          className={`fixed z-50 overflow-auto rounded-xl border border-sky-300 bg-sky-100 p-3 text-sm text-black shadow-lg ${pinned ? "" : "pointer-events-none"}`}
          style={{
            width: "min(22rem, calc(100vw - 16px))",
            left: Math.max(8, Math.min(active.x + 12, window.innerWidth - 360)),
            ...(active.y > window.innerHeight / 2 ? { bottom: window.innerHeight - active.y + 8 } : { top: active.y + 12 }),
            maxHeight: "calc(50dvh - 16px)",
          }}>
          <strong>{active.day} · 결제자 {(payersByDay[active.day]?.length ?? 0).toLocaleString("ko-KR")}명</strong>
          <ul className="divide-y divide-sky-200">
            {(payersByDay[active.day] ?? []).map((person, index) => <li key={index} className="py-1.5">
              <div className="flex justify-between gap-2"><b>{person.name || "이름 미기재"}</b><span>{person.amount.toLocaleString("ko-KR")}원</span></div>
              <div>{person.phone || "전화번호 미기재"} · {person.utm}</div>
            </li>)}
          </ul>
        </div>, document.body)}
      <figcaption className="mt-2 text-xs text-muted-foreground">11D는 웨비나 11일 전, +1D는 1일 후입니다. 막대는 해당 날짜에 처음 무료강의를 신청한 사람 중 유료 결제자 수이며, 빨간 별은 그 수가 가장 많았던 날을 표시합니다.</figcaption>
    </figure>
  );
}
