"use client";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { openableQuickLink } from "@/lib/course-operations/quick-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { channels, dispatchLabel, isQuantityVariable, localInput, messageValues, plannedTime, previewMessage, sessions, slots, suggestedTalkCode,
  type plannerSelection, type Channel, type Dispatch, type Draft, type Schedule, type Session } from "@/lib/webinar-messages/model";
import type { Planner } from "@/lib/webinar-messages/server";
import type { Warmup } from "@/lib/webinar-messages/warmups";
import { WebinarChatWarmups } from "./webinar-chat-warmups";

const count = (n: number) => n.toLocaleString("ko-KR");
const displayTime = (date: string) => localInput(date).slice(5).replace("T"," ");
const asDate = (value: string) => value ? value + ":00+09:00" : null;
type Preview = { token: string; count: number; content: string };
type DraftFields = Pick<Draft, "template_id" | "variables">;
type Times = Pick<Schedule, "starts_at">;

export function WebinarMessagePlanner({ initial, warmups, initialSelection }: {
  initial: Planner; warmups: Warmup[]; initialSelection: ReturnType<typeof plannerSelection>;
}) {
  const [warmupOpen, setWarmupOpen] = useState(initialSelection.warmupDay !== null);
  const [slotId, setSlotId] = useState(initialSelection.slotId);
  const [channel, setChannel] = useState<Channel>(initialSelection.channel);
  const [textDrafts, setTextDrafts] = useState(initial.textDrafts);
  const [textEdits, setTextEdits] = useState<Record<string,string>>({});
  const [schedules, setSchedules] = useState(initial.schedules);
  const [scheduleEdits, setScheduleEdits] = useState<Partial<Record<Session, Times>>>({});
  const [drafts, setDrafts] = useState(initial.drafts);
  const [edits, setEdits] = useState<Record<string,DraftFields>>({});
  const [history, setHistory] = useState(initial.history);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Preview | null>(null);
  const [now, setNow] = useState(0);
  const endpoint = `/api/course-operations/${initial.course.id}/webinar-messages`;
  const slot = slots.find(s => s.id === slotId)!;
  const session = slot.session;
  const savedSchedule = schedules[session];
  const schedule = { ...savedSchedule, ...scheduleEdits[session] };
  const key = slotId + "/" + channel;
  const saved = drafts[key];
  const savedText = textDrafts[slotId];
  const textBody = textEdits[slotId] ?? savedText?.body ?? "";
  const templates = initial.templates;
  const suggestion = templates.find(t => t.code === suggestedTalkCode(session,slot.moment));
  const form = edits[key] ?? saved ?? { template_id: suggestion?.id ?? "", variables: {} };
  const template = templates.find(t => t.id === form.template_id);
  const { names, variables } = template ? messageValues(template,initial.course,session,schedule,form.variables) : { names: [], variables: {} };
  const rendered = template && previewMessage(template,variables,names,initial.sample);
  const sent = history.find(j => j.webinar_slot === slotId && j.webinar_channel === channel);
  const sessionSlots = slots.filter(s => s.session === session);
  const dirtySchedule = Boolean(scheduleEdits[session]);
  const waiting = history.some(j => j.status === "processing" || j.status === "unconfirmed");
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setTimeout(update,0);
    const interval = window.setInterval(update,30000);
    return () => { clearTimeout(timer); clearInterval(interval); };
  }, []);
  useEffect(() => {
    const refresh = () => {
      void fetch(endpoint,{ cache:"no-store" }).then(async r => { if (r.ok) setHistory(await r.json()); }).catch(() => {});
    };
    const timer = window.setInterval(refresh,waiting ? 10000 : 60000);
    window.addEventListener("focus",refresh);
    return () => {clearInterval(timer); window.removeEventListener("focus",refresh);};
  }, [endpoint,waiting]);

  async function post<T>(payload: object): Promise<T> {
    const response = await fetch(endpoint,{ method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "요청을 처리하지 못했습니다.");
    return result;
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    try { await action(); }
    catch (error) { toast(error instanceof Error ? error.message : "요청에 실패했습니다.",{tone:"error"}); }
    finally { setBusy(false); }
  }
  function editTime(fields: Partial<Times>) { setScheduleEdits({ ...scheduleEdits,[session]:{ ...schedule,...fields } }); }
  function editVariable(name: string, value: string) {
    setEdits({...edits,[key]:{...form,variables:{...form.variables,[name]:value}}});
  }
  async function saveTimes() {
    const result = await post<{ revision: number }>({ action:"schedule",session,revision:savedSchedule.revision,start:schedule.starts_at });
    setSchedules({ ...schedules,[session]:{...schedule,revision:result.revision} });
    setScheduleEdits({ ...scheduleEdits,[session]:undefined });
    toast("회차 일정을 저장했습니다.");
  }
  async function saveDraft() {
    const result = await post<{ revision: number }>({ action:"save",slot:slotId,channel,template:form.template_id,variables:form.variables,revision:saved?.revision ?? 0 });
    setDrafts({ ...drafts,[key]:{ ...form,revision:result.revision } });
    const next = { ...edits }; delete next[key]; setEdits(next);
    toast("발송 문구를 저장했습니다.");
  }
  async function saveText() {
    const result = await post<{revision:number}>({action:"saveText",slot:slotId,revision:savedText?.revision ?? 0,body:textBody});
    setTextDrafts({...textDrafts,[slotId]:{body:textBody,revision:result.revision}});
    toast("문자 원고를 저장했습니다.");
  }
  async function send() {
    if (!confirm) return;
    try {
      await post({ action:"send",slot:slotId,channel,token:confirm.token });
      toast("발송을 요청했습니다.");
      setHistory(h => [...h,{ webinar_slot:slotId,webinar_channel:channel,status:"processing",requested_count:confirm.count,success_count:0,failed_count:0,created_at:new Date().toISOString() }]);
    } finally {
      setConfirm(null);
      const response = await fetch(endpoint,{cache:"no-store"});
      if (response.ok) setHistory(await response.json() as Dispatch[]);
    }
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="메시지 종류 및 회차" className="flex flex-wrap gap-2">{(Object.keys(sessions) as Session[]).map(s =>
        <Button key={s} disabled={busy} aria-pressed={!warmupOpen && s===session} variant={!warmupOpen && s===session?"default":"outline"} onClick={()=>{setWarmupOpen(false);setSlotId(slots.find(v=>v.session===s)!.id);}}>{sessions[s]}</Button>)}
        <Button disabled={busy} aria-pressed={warmupOpen} variant={warmupOpen?"default":"outline"} onClick={()=>setWarmupOpen(true)}>단톡방 예열 메시지</Button>
      </nav>
      {!warmupOpen && <p className="text-sm">무료 명단 발송 대상 <b>{count(initial.targetCount)}명</b> · 중복·번호 오류 제외 {count(initial.excluded)}건</p>}
    </div>
    <div hidden={!warmupOpen}><WebinarChatWarmups initialDay={initialSelection.warmupDay ?? 5} courseId={initial.course.id} startsAt={schedules.webinar.starts_at} initial={warmups} active={warmupOpen}/></div>
    {!warmupOpen && <>
    <fieldset disabled={busy} className="flex flex-wrap items-end gap-3 rounded-xl border px-4 pb-3 pt-1">
      <legend className="px-2 font-semibold">{sessions[session]} 일정 · 한국시간</legend>
      <label className="grid gap-1 text-sm">시작 일시<Input type="datetime-local" disabled={session==="webinar"} value={localInput(schedule.starts_at)} onChange={e=>editTime({starts_at:asDate(e.target.value)})}/></label>
      {session !== "webinar" && <Button variant="outline" disabled={!dirtySchedule} onClick={()=>run(saveTimes)}>일정 저장</Button>}
      <div className="grid w-full min-w-0 gap-2 sm:grid-cols-2 lg:w-auto lg:flex-1 xl:grid-cols-4">{([["short","짧은 주소"],["chat","무료 단톡방"],["youtube","유튜브 라이브"],["zoom","줌 앵콜"]] as const).map(([key,label])=>{
        const href = openableQuickLink(initial.links[key]);
        return <div key={key} className="min-w-0 rounded-md border px-2 py-1"><span className="block text-xs font-medium">{label}</span>
          {href ? <a className="flex min-w-0 items-center gap-1 text-sm text-primary underline underline-offset-2" href={href} target="_blank" rel="noopener noreferrer" aria-label={label+" 바로가기"} title={href}>
            <span className="truncate">{initial.links[key]}</span><ExternalLink className="size-3.5 shrink-0" aria-hidden="true"/></a>
            : <span className="text-xs text-muted-foreground">미등록</span>}</div>;
      })}</div>
    </fieldset>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.5fr)]">
      <section className="rounded-xl border p-4"><h2 className="mb-3 font-semibold">발송 시점</h2>
        <div className="grid gap-1">{sessionSlots.map(s=>{
          const date = plannedTime(s.moment,savedSchedule);
          const due = date && now >= Date.parse(date);
          return <button key={s.id} type="button" aria-pressed={s.id===slotId} disabled={busy} onClick={()=>setSlotId(s.id)}
            className={`rounded-lg border p-3 text-left ${s.id===slotId?"border-primary bg-muted":"border-transparent hover:bg-muted/50"}`}>
            <span className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-sm">{s.label}</b><span className="text-xs text-muted-foreground">{date?displayTime(date): s.moment==="end"?"실제 종료 시":"시작 일시 미정"}</span></span>
            <span className="mt-1 flex flex-wrap gap-3 text-xs">{(["talk","text"] as const).map(ch=>{
              if (ch==="text") return <span key={ch} className="text-muted-foreground">문자 · {textDrafts[s.id]?.body.trim()?"작성됨":"미작성"}</span>;
              const job=history.find(j=>j.webinar_slot===s.id && j.webinar_channel===ch);
              const ready=drafts[s.id+"/"+ch];
              return <span key={ch} className={job?.status==="completed"?"text-emerald-700":ready && due?"font-semibold text-amber-700":"text-muted-foreground"}>{channels[ch]} · {job?dispatchLabel(job.status):ready?(due?"발송 시각 경과":"저장됨"):"미작성"}</span>;
            })}</span>
          </button>;
        })}</div>
      </section>
      <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-xl border p-5">
        <h2 className="font-semibold">{sessions[session]} · {slot.label}</h2>
        <div className="flex gap-2">{(["talk","text"] as const).map(ch=><Button key={ch} size="sm" variant={ch===channel?"default":"outline"} aria-pressed={ch===channel} onClick={()=>setChannel(ch)}>{channels[ch]}</Button>)}</div>
        {channel === "text" ? <>
          <label className="grid gap-1.5 text-sm">문자 원고<textarea rows={9} maxLength={30000} className="w-full rounded-md border bg-background px-3 py-2" value={textBody}
            onChange={e=>setTextEdits({...textEdits,[slotId]:e.target.value})}/></label>
          <div className="flex justify-end gap-2"><Button variant="outline" disabled={!textBody} onClick={()=>run(async()=>{
            await navigator.clipboard.writeText(textBody); toast("문자 원고를 복사했습니다.");
          })}>원고 복사</Button><Button disabled={textBody === (savedText?.body ?? "")} onClick={()=>run(saveText)}>원고 저장</Button></div>
        </> : <>
        <label className="grid gap-1.5 text-sm">등록 템플릿<select disabled={!!sent} className="h-10 w-full rounded-md border bg-background px-3" value={form.template_id}
          onChange={e=>setEdits({...edits,[key]:{template_id:e.target.value,variables:{}}})}>
          <option value="">템플릿 선택</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {template && <>
          {names.length>0 && <p className="text-sm text-muted-foreground">{names.join(" · ")}에는 수신자 이름이 들어갑니다.</p>}
          <div className="grid gap-3 sm:grid-cols-2">{template.keys.filter(k=>!names.includes(k)).map(k=><label key={k} className="grid gap-1 text-sm">{k}
            {isQuantityVariable(k) ? <GroupedNumberInput min={0} disabled={!!sent} value={form.variables[k] ?? ""} onValueChange={value=>editVariable(k,value)}/> :
              <textarea className="min-h-10 rounded-md border bg-background px-3 py-2" rows={1} disabled={!!sent} value={form.variables[k] ?? variables[k] ?? ""} onChange={e=>editVariable(k,e.target.value)}/>}</label>)}</div>
          <div className="rounded-lg bg-muted p-4"><h3 className="mb-2 text-sm font-semibold">문구 미리보기</h3>
            <p className="whitespace-pre-wrap break-words text-sm">{rendered?.content || "템플릿 관리에서 미리보기 본문을 등록해 주세요."}</p></div>
        </>}
        {sent ? <p aria-live="polite" className="rounded-md border p-3 text-sm">{dispatchLabel(sent.status)} · 요청 {count(sent.requested_count)}명 · 성공 {count(sent.success_count)}명 · 실패 {count(sent.failed_count)}명 · {displayTime(sent.created_at)}</p> :
          <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={!template || (!edits[key] && !!saved)} onClick={()=>run(saveDraft)}>문구 저장</Button>
            <Button disabled={!saved || !!edits[key] || dirtySchedule || initial.targetCount===0} onClick={()=>run(async()=>setConfirm(await post<Preview>({action:"preview",slot:slotId,channel})))}>{channels[channel]} 보내기</Button></div>}
        </>}
      </fieldset>
    </div>
    <Dialog open={!!confirm} onOpenChange={open=>{if (!open && !busy) setConfirm(null);}}><DialogContent>
      <DialogHeader><DialogTitle>{sessions[session]} · {slot.label} {channels[channel]} 발송</DialogTitle>
        <DialogDescription>지금 무료수강생 {count(confirm?.count ?? 0)}명에게 발송합니다.</DialogDescription></DialogHeader>
      <p className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-sm">{confirm?.content}</p>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setConfirm(null)}>취소</Button><Button disabled={busy} onClick={()=>run(send)}>지금 발송</Button></DialogFooter>
    </DialogContent></Dialog>
    </>}
  </div>;
}
