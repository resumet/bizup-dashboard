"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type MouseEvent } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { calendarDates, monthTitle, shiftMonth } from "@/lib/hr-leave/calendar";
import { allocateSelection, leaveDateRange, leaveDaysForUnit, type MonthlyLeave } from "@/lib/hr-leave/policy";
import type { HrLeaveUnit } from "@/lib/hr-leave/types";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
const units = [["full", "종일"], ["am", "오전 반차"], ["pm", "오후 반차"]] as const;

function activate(event: MouseEvent, action: () => void) {
  // Keyboard activation or a second click. Touch devices can use a single tap.
  if (event.detail === 0 || event.detail === 2 || (event.detail === 1 && window.matchMedia("(pointer: coarse)").matches)) action();
}

export function LeavePlanner({ today, allowances }: { today: string; allowances: Record<string, MonthlyLeave> }) {
  const router = useRouter();
  const current = today.slice(0, 7);
  const [center, setCenter] = useState(current);
  const [retroactive, setRetroactive] = useState(false);
  const [dates, setDates] = useState<string[]>([]);
  const [unit, setUnit] = useState<HrLeaveUnit>("full");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const range = leaveDateRange(today, retroactive);
  const earliest = leaveDateRange(today, true).min.slice(0, 7);
  const months = [-1, 0, 1].map(offset => shiftMonth(center, offset));
  const total = dates.length * leaveDaysForUnit(unit);

  function toggle(date: string) {
    setDates(list => list.includes(date) ? list.filter(item => item !== date) : [...list, date].sort());
  }

  const allocations = Object.entries(allowances).map(([year, balance]) =>
    allocateSelection(balance, dates.filter(date => date.startsWith(year)), leaveDaysForUnit(unit)));
  const extra = allocations.reduce((sum, row) => sum + row.extraDays, 0);
  const exceeds = allocations.some(row => !row.allowed);

  async function submit() {
    if (!dates.length || busy || exceeds) return;
    setBusy(true);
    try {
      const response = await fetch("/api/hr/leave", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request", leaveDates: dates, retroactive, unit, reason }),
      });
      if (!response.ok) throw new Error((await response.json()).message || "휴가 신청에 실패했습니다.");
      toast(`휴가 ${dates.length.toLocaleString("ko-KR")}건을 신청했습니다.`);
      router.replace("/hr/leave?year=" + dates[0].slice(0, 4));
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "휴가 신청에 실패했습니다.", { tone: "error" });
      setBusy(false);
    }
  }

  return <div className="mx-auto w-full max-w-[1500px] space-y-5 p-4 md:p-6">
    <div className="flex items-center gap-3">
      <Button variant="outline" size="icon" asChild><Link href="/hr/leave" aria-label="휴가 목록"><ArrowLeft /></Link></Button>
      <h1 className="text-2xl font-bold">휴가 신청</h1>
    </div>
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="size-4" checked={retroactive} onChange={e => {
              setRetroactive(e.target.checked);
              if (!e.target.checked) setDates(list => list.filter(date => date >= today));
            }} />소급신청
          </label>
          <span className="text-sm text-muted-foreground">{range.min} ~ {range.max}</span>
        </div>
        <div className="flex gap-1">
          <Button variant="outline" size="icon-sm" aria-label="이전 달" disabled={months[0] <= earliest} onClick={() => setCenter(months[0])}><ChevronLeft /></Button>
          <Button variant="outline" size="sm" onClick={() => setCenter(current)}>이번 달</Button>
          <Button variant="outline" size="icon-sm" aria-label="다음 달" disabled={months[2] >= range.max.slice(0, 7)} onClick={() => setCenter(months[2])}><ChevronRight /></Button>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {months.map(month => <section key={month} className="rounded-xl border bg-card p-3">
          <h2 className={`mb-3 text-center font-semibold ${month === current ? "text-primary" : ""}`}>{monthTitle(month)}</h2>
          <p className="mb-3 text-center text-xs text-muted-foreground">
            기본 잔여 {allowances[month.slice(0, 4)]?.base[Number(month.slice(5)) - 1] ?? 0}일
          </p>
          <div className="grid select-none grid-cols-7 gap-1 text-center text-sm">
            {weekdays.map(day => <span key={day} className="pb-2 text-xs text-muted-foreground">{day}</span>)}
            {calendarDates(month).map((date, i) => {
              if (!date.startsWith(month)) return <span key={date} />;
              const selected = dates.includes(date);
              return <button type="button" key={date} aria-label={date} aria-pressed={selected}
                disabled={date < range.min || date > range.max}
                onClick={event => activate(event, () => toggle(date))}
                className={`h-10 touch-manipulation rounded-lg font-medium disabled:opacity-25 enabled:cursor-pointer ${date === today ? "ring-1 ring-primary" : ""} ${selected ? "bg-primary text-primary-foreground" : "enabled:hover:bg-muted " + (i % 7 === 6 ? "text-red-600" : i % 7 === 5 ? "text-blue-600" : "")}`}>
                {Number(date.slice(-2))}
              </button>;
            })}
          </div>
        </section>)}
      </div>
      <div className="grid gap-5 rounded-xl border bg-card p-5 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="font-semibold">선택 목록 · {dates.length.toLocaleString("ko-KR")}건</h2>
          <p className="text-sm text-muted-foreground">날짜를 더블클릭해 선택하고, 선택 목록에서 더블클릭해 취소하세요. 터치 화면에서는 한 번 누르세요.</p>
          <div className="flex flex-wrap gap-2">
            {dates.map(date => <button key={date} type="button" aria-label={date + " 선택 취소"}
              className="flex touch-manipulation select-none items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-900 hover:bg-blue-100"
              onClick={event => activate(event, () => toggle(date))}>
              {date}{date < today && <span className="text-amber-800">소급신청</span>}<X size={14} />
            </button>)}
          </div>
          {dates.some(date => date.slice(0,4) > today.slice(0,4)) && <p className="text-sm text-muted-foreground">내년 휴가는 내년 휴가 부여 후 승인할 수 있습니다.</p>}
        </section>
        <div className="space-y-3">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm font-semibold">사용 단위</legend>
            {units.map(([value, label]) => <Button key={value} type="button" variant={unit === value ? "default" : "outline"} aria-pressed={unit === value} onClick={() => setUnit(value)}>{label}</Button>)}
          </fieldset>
          <label className="block text-sm font-semibold" htmlFor="leave-reason">메모</label>
          <Textarea id="leave-reason" maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} placeholder="선택 입력" />
          <p className="text-sm text-muted-foreground">기본휴가는 월 1일이며 이월되지 않습니다. 초과분은 승인된 추가휴가에서 차감합니다.</p>
          {Object.entries(allowances).map(([year, balance]) => <p key={year} className="text-sm">{year}년 추가휴가 잔여 {balance.extra.toLocaleString("ko-KR")}일</p>)}
          {exceeds && <p role="alert" className="text-sm text-destructive">선택한 달의 기본휴가와 추가휴가가 부족합니다. 날짜나 사용 단위를 변경하세요.</p>}
          <div className="flex flex-wrap items-center justify-end gap-4">
            <span className="text-sm font-semibold">기본 {total - extra}일 · 추가 {extra}일 · 총 {total.toLocaleString("ko-KR")}일</span>
            <Button disabled={!dates.length || busy || exceeds} onClick={submit}>{busy ? "신청 중" : "휴가 신청"}</Button>
          </div>
        </div>
      </div>
    </fieldset>
  </div>;
}
