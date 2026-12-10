"use client";
import { useState } from "react";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";

type Option = { key:string;name:string;medium:string;multiple:number;spend:number;courses:number };
const number = (n:number)=>Math.round(n).toLocaleString("ko-KR");
export function ChannelPlan({options}:{options:Option[]}) {
  const [selected,setSelected]=useState(options[0]?.key ?? "");
  const [budget,setBudget]=useState<string|null>(null);
  const channel=options.find(o=>o.key===selected);
  if (!channel) return null;
  const average=Math.round(channel.spend/channel.courses);
  const raw=budget ?? String(average);
  return <section className="rounded-xl border p-5">
    <h2 className="mb-4 text-lg font-semibold">다음 강의 예산 시뮬레이션</h2>
    <div className="grid gap-4 sm:grid-cols-3">
      <label className="grid gap-1 text-sm">매체/채널<select className="h-10 rounded-md border bg-background px-2" value={selected} onChange={e=>{setSelected(e.target.value);setBudget(null);}}>
        {options.map(o=><option key={o.key} value={o.key}>{o.medium} · {o.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">예상 투입비 (원)<GroupedNumberInput min={0} value={raw} onValueChange={v=>{if(Number.isSafeInteger(Number(v))) setBudget(v);}}/></label>
      <div aria-live="polite" className="text-sm">예상 결제금액<p className="mt-1 text-xl font-semibold tabular-nums">{raw ? number(Number(raw)*channel.multiple)+"원" : "—"}</p></div>
    </div>
    <p className="mt-3 text-xs text-muted-foreground">기본 예산은 비교 가능한 강의 {number(channel.courses)}개의 회당 평균 투입비 {number(average)}원입니다. 예상 결제금액은 입력한 예산에 과거 매출배수를 곱한 추정치입니다.</p>
  </section>;
}
