"use client";

import {useState} from "react";
import {ClipboardPaste} from "lucide-react";
import {Button} from "@/components/ui/button";
import {toast} from "@/components/ui/toast";
import {ko,labels,responses,type Draft} from "@/lib/warmup/model";
import {importQuestions,parseQuestions,questionExample} from "@/lib/warmup/import-questions";
import {missionExample} from "@/lib/warmup/mission-example";
import {input,message} from "./client";

function preview(source:string,n:number){
  try{return {groups:parseQuestions(source,n),error:""};}
  catch(e){return {groups:[],error:message(e)};}
}

export function QuestionImport({draft,n,update}:{draft:Draft;n:number;update:(d:Draft)=>void}){
  const [open,setOpen]=useState(false);
  const [source,setSource]=useState("");
  const [replace,setReplace]=useState(false);
  const {groups,error}=open&&source.trim()?preview(source,n):{groups:[],error:""};
  const existing=draft.days.filter(d=>groups.some(g=>g.n===d.n))
    .flatMap(d=>d.blocks.filter(b=>responses.includes(b.type)||(groups.find(g=>g.n===d.n)?.mission&&["heading","text"].includes(b.type)))).length;
  function apply(){
    if(!groups.length)return;
    try{
      update(importQuestions(draft,groups,replace));
      setSource("");setReplace(false);setOpen(false);
      toast("편집기에 적용했습니다. 초안을 저장해 주세요.",{tone:"info"});
    }catch(e){toast(message(e),{tone:"error"});}
  }
  return <div className="space-y-3">
    <Button variant="outline" aria-expanded={open} onClick={()=>setOpen(!open)}><ClipboardPaste/>미션·문항 일괄 등록</Button>
    {open&&<div className="space-y-3 rounded-xl border bg-muted/20 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="mission-source" className="font-semibold">미션 원문</label>
        <Button size="sm" variant="outline" disabled={!!source.trim()} onClick={()=>setSource(missionExample)}>하루 전체 예시</Button>
        <Button size="sm" variant="outline" disabled={!!source.trim()} onClick={()=>setSource(questionExample)}>예시 불러오기</Button>
      </div>
      <textarea id="mission-source" className={input} rows={10} maxLength={150000} value={source}
        placeholder={questionExample} onChange={e=>{setSource(e.target.value);setReplace(false);}}/>
      <p>날짜를 생략하면 D-{n}에 적용합니다. 여러 날은 ‘D-7 미션 제목’처럼 구분하고 날마다 1번부터 시작하세요. 선택지는 줄마다 -를 붙이거나 한 줄에 공백을 둔 /로 구분하세요.</p>
      {error&&<p role="alert" className="text-destructive">{error}</p>}
      {groups.map(g=><section key={g.n} className="space-y-3 rounded-lg border bg-background p-3 [overflow-wrap:anywhere]">
        <h3 className="font-semibold">D-{g.n} · {g.title||draft.days.find(d=>d.n===g.n)?.title} · {ko(g.questions.length+(g.practice?2:0)+(g.quick?1:0))}문항</h3>
        {g.chat&&<details><summary>단톡방 발송 문구</summary><p className="whitespace-pre-wrap">{g.chat}</p></details>}
        {g.mission&&<strong>{g.mission}</strong>}
        {g.questions.map((q,i)=><div key={i} className="space-y-1">
          <p className="font-medium">{i+1}. {q.text}</p>
          <p className="text-xs text-muted-foreground">{labels[q.type]}{q.options.length>0&&" · 선택지 "+ko(q.options.length)+"개"}</p>
          <ul className="list-disc pl-5">{q.options.map(v=><li key={v}>{v}</li>)}</ul>
          {q.answer&&<p>정답 {q.answer} {q.explanation}</p>}
        </div>)}
        {g.steps&&<p className="whitespace-pre-line">{g.steps}</p>}
        {g.practice&&<p>직접 입력 · 상품 후보 / 구매자가 불편해하는 점</p>}
        {g.quick&&<p>간편 미션 · {g.quick.text} {g.quick.options.join(" / ")}</p>}
        {g.completion&&<p>완료 문구 · {g.completion}</p>}
        {g.reading&&<p>추천 읽을거리 · {g.reading} (본문 작성 후 공개)</p>}
      </section>)}
      {existing>0&&<label className="flex items-center gap-2"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>
        해당 날짜의 기존 {groups.some(g=>g.mission)?"문항 및 본문":"질문"} {ko(existing)}개 교체</label>}
      <Button disabled={!groups.length} onClick={apply}>{groups.some(g=>g.mission||g.chat)?"미션 적용":replace?"문항 교체":"문항 추가"}</Button>
    </div>}
  </div>;
}
