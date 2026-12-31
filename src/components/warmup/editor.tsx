"use client";

import {createContext,useContext,useState,type ReactNode} from "react";
import {ArrowDown,ArrowUp,GripVertical,Plus,Trash2,Upload} from "lucide-react";
import {Button} from "@/components/ui/button";
import {toast} from "@/components/ui/toast";
import {block,choices,labels,localTime,numbers,safeUrl,type Block,type Draft,type Kind} from "@/lib/warmup/model";
import {QuestionImport} from "./question-import";
import {api,box,input,message} from "./client";

export const UploadState=createContext<(busy:boolean)=>void>(()=>{});
export function Picture({course,url,update}:{course:string;url:string;update:(value:string)=>void}){
  const [busy,setBusy]=useState(false);const uploading=useContext(UploadState);
  async function upload(file:File){
    if(file.size>4000000){toast("이미지는 4MB 이하로 선택해 주세요.",{tone:"error"});return;}
    setBusy(true);uploading(true);
    const form=new FormData();form.set("file",file);form.set("course",course);
    try{const r=await api<{url:string}>("/image","POST",form);update(r.url);toast("이미지를 업로드했습니다.");}
    catch(e){toast(message(e),{tone:"error"});}finally{setBusy(false);uploading(false);}
  }
  return <div className="flex items-center gap-2">
    {safeUrl(url)&&<img src={url} alt="" className="size-12 rounded-md object-cover"/>}
    <input className={input} type="url" placeholder="https://" value={url} aria-label="이미지 주소" onChange={e=>update(e.target.value)}/>
    {course&&<label className="flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium focus-within:ring">
      <Upload size={15}/>{busy?"업로드 중":"파일 선택"}<input type="file" className="sr-only" disabled={busy||!course} accept="image/jpeg,image/png,image/gif,image/webp" onChange={e=>{
        const file=e.target.files?.[0];if(file)void upload(file);e.target.value="";
      }}/></label>}
  </div>;
}

function ComparisonFields({table:t,course,change}:{table:NonNullable<Block["comparison"]>;course:string;change:(patch:Partial<NonNullable<Block["comparison"]>>)=>void}){
  return <div className="space-y-3">
    <label>비교표 제목<input className={input} maxLength={160} value={t.title} onChange={e=>change({title:e.target.value})}/></label>
    {(["a","b"] as const).map(k=>{
      const image=k==="a"?"imageA":"imageB";
      return <fieldset key={k} className="min-w-0 space-y-2"><legend>상품 {k.toUpperCase()} 이름 및 사진</legend>
        <input className={input} maxLength={80} value={t[k]} aria-label={k+" 열 제목"} onChange={e=>change({[k]:e.target.value})}/>
        <Picture course={course} url={t[image]} update={url=>change({[image]:url})}/>
      </fieldset>;
    })}
    <div className="grid grid-cols-[1fr_1.4fr_1.4fr_2rem] gap-1 text-sm">
      <strong>구분</strong><strong>{t.a}</strong><strong>{t.b}</strong><span/>
      {t.rows.map((row,i)=><div className="contents" key={i}>
        {(["label","a","b"] as const).map(k=><textarea key={k} className={input+" min-w-0"} rows={2} value={row[k]} aria-label={(i+1)+"행 "+k}
          maxLength={k==="label"?80:240} onChange={e=>change({rows:t.rows.map((r,j)=>i===j?{...r,[k]:e.target.value}:r)})}/>)}
        <Button variant="ghost" size="icon-sm" disabled={t.rows.length===1} aria-label="비교 항목 삭제" onClick={()=>change({rows:t.rows.filter((_,j)=>i!==j)})}><Trash2/></Button>
      </div>)}
    </div>
    <Button size="sm" variant="outline" disabled={t.rows.length>=20} onClick={()=>change({rows:[...t.rows,{label:"",a:"",b:""}]})}><Plus/>비교 항목 추가</Button>
    <label className="block">표 아래 안내 문구<input className={input} maxLength={500} value={t.note} onChange={e=>change({note:e.target.value})}/></label>
    <strong>1. 상품 선택 질문</strong>
  </div>;
}

function BlockFields({b,update,course}:{b:Block;update:(patch:Partial<Block>)=>void;course:string}){
  const t=b.type==="comparison"?b.comparison:undefined;
  function change(patch:Partial<NonNullable<Block["comparison"]>>){if(t)update({comparison:{...t,...patch}});}
  return <div className="space-y-2">
    {t&&<ComparisonFields table={t} course={course} change={change}/>}
    {!["divider"].includes(b.type)&&<textarea rows={b.type==="text"?4:2} maxLength={4000} value={b.text} aria-label={labels[b.type]+" 내용"} className={input}
      placeholder={b.type==="image"?"이미지 설명":b.type==="video"?"영상 설명 및 대체 안내":"문구를 입력하세요."} onChange={e=>update({text:e.target.value})}/>}
    {b.type==="image"&&<Picture course={course} url={b.url} update={url=>update({url})}/>}
    {["video","button"].includes(b.type)&&<input type="url" className={input} value={b.url} aria-label={labels[b.type]+" 주소"} onChange={e=>update({url:e.target.value})}
      placeholder={b.type==="video"?"YouTube, Vimeo 또는 직접 영상 HTTPS 주소":"https://"}/>}
    {choices.includes(b.type)&&b.type!=="quiz"&&<div className="space-y-2">
      {b.options.map((option,i)=><div key={i} className="flex items-center gap-2">
        <input value={option} className={input} aria-label={"선택지 "+(i+1)} maxLength={160} onChange={e=>update({options:b.options.map((v,j)=>i===j?e.target.value:v)})}/>
        {b.options.length>2&&<Button variant="ghost" size="icon" aria-label="선택지 삭제" onClick={()=>update({options:b.options.filter((_,j)=>j!==i)})}><Trash2/></Button>}
      </div>)}
      {b.type!=="vote"&&b.options.length<20&&<Button variant="outline" size="sm" onClick={()=>update({options:[...b.options,""]})}><Plus/>선택지 추가</Button>}
    </div>}
    {t&&<>
      <label className="block font-semibold">2. 선택 이유 질문<input value={t.reason} className={input} maxLength={240} onChange={e=>change({reason:e.target.value})}/></label>
      {t.reasons.map((v,i)=><div className="flex items-center gap-2" key={i}>
        <input className={input} value={v} aria-label={"선택 이유 "+(i+1)} maxLength={160} onChange={e=>change({reasons:t.reasons.map((r,j)=>i===j?e.target.value:r)})}/>
        <Button variant="ghost" size="icon" disabled={t.reasons.length<=2} aria-label="선택 이유 삭제" onClick={()=>change({reasons:t.reasons.filter((_,j)=>i!==j)})}><Trash2/></Button>
      </div>)}
      <Button variant="outline" size="sm" disabled={t.reasons.length>=20} onClick={()=>change({reasons:[...t.reasons,""]})}><Plus/>선택 이유 추가</Button>
      <label className="block">제출 후 공개할 강사 해설<textarea rows={5} maxLength={1000} className={input} value={b.explanation??""} onChange={e=>update({explanation:e.target.value})}/></label>
    </>}
    {b.type==="quiz"&&<div className="flex gap-2">
      <select className={input+" max-w-28"} aria-label="정답" value={b.answer} onChange={e=>update({answer:e.target.value as "O"|"X"})}><option value="O">정답 O</option><option value="X">정답 X</option></select>
      <input className={input} value={b.explanation} placeholder="해설" onChange={e=>update({explanation:e.target.value})}/>
    </div>}
    {!t&&[...choices,"question"].includes(b.type)&&<label className="flex items-center gap-3 text-sm">분석 항목
      <select className={input+" flex-1"} value={b.field} onChange={e=>update({field:e.target.value})}>
        {Object.entries({"":"기타",experience_level:"경험 수준",primary_pain_point:"주요 고민",customer_type:"고객 유형",difficult_stage:"어려운 단계",objection:"장애물",question:"질문",quiz_answer:"퀴즈",selected_product:"상품 투표",practice_choice:"실습 선택",product_candidate:"상품 후보",product_problem:"구매자 불편",quick_mission:"간편 미션"}).map(([k,t])=><option key={k} value={k}>{t}</option>)}
      </select></label>}
    {[...choices,"question","video","intent"].includes(b.type)&&<label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={b.required} onChange={e=>update({required:e.target.checked})}/>미션 완료에 필수{b.type==="video"?" (70% 시청)":""}</label>}
  </div>;
}

export function Editor({draft,course,update,n,select,children}:{draft:Draft;course:string;update:(d:Draft)=>void;n:number;select:(n:number)=>void;children?:ReactNode}){
  const [kind,setKind]=useState<Kind>("text");
  const [drag,setDrag]=useState(-1);
  const day=draft.days.find(d=>d.n===n)!;
  const video=({7:"강사 인사",6:"오해 깨기",4:"사례",1:"라이브 예고"} as Record<number,string>)[n];
  function edit(patch:Partial<typeof day>){update({...draft,days:draft.days.map(d=>d.n===n?{...d,...patch}:d)});}
  function move(from:number,to:number){
    if(from===to||from<0||to<0||to>=day.blocks.length)return;
    const blocks=day.blocks.slice();blocks.splice(to,0,...blocks.splice(from,1));edit({blocks});
  }
  return <section className={box+" space-y-4"}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">7일 콘텐츠</h2>
      <div className="flex flex-wrap gap-1">{numbers.map(i=><Button key={i} variant={n===i?"default":"outline"} size="sm" aria-pressed={n===i} onClick={()=>select(i)}>D-{i}</Button>)}</div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2"><label>미션 제목<input className={input} value={day.title} maxLength={100} onChange={e=>edit({title:e.target.value})}/></label>
      <label>공개 시각 (한국시간)<input disabled={!course} type="datetime-local" className={input} value={localTime(day.unlock)} onChange={e=>{if(e.target.value)edit({unlock:new Date(e.target.value+"+09:00").toISOString()});}}/></label></div>
    <QuestionImport draft={draft} n={n} update={update}/>
    <details className="rounded-xl border p-3 text-sm">
      <summary className="cursor-pointer font-medium">단톡방 발송 문구 · 미션 완료 문구</summary>
      <label className="mt-3 block">단톡방 발송 문구<textarea aria-label="단톡방 발송 문구" className={input} rows={8} maxLength={10000} value={day.chat??""} onChange={e=>edit({chat:e.target.value})}/></label>
      <label className="mt-3 block">미션 완료 문구<textarea aria-label="미션 완료 문구" className={input} rows={3} maxLength={4000} value={day.completion??""} onChange={e=>edit({completion:e.target.value})}/></label>
    </details>
    {children}
    {video&&!day.blocks.some(b=>b.type==="video")&&<Button variant="outline" disabled={day.blocks.length>=40}
      onClick={()=>edit({blocks:[block("video",video+" 영상"),...day.blocks]})}><Plus/>{video} 영상 추가</Button>}
    {day.blocks.map((b,i)=><div key={b.id} className={"space-y-3 rounded-xl border bg-muted/20 p-3 "+(drag===i?"opacity-50":"")}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(drag,i);setDrag(-1);}}>
      <div className="flex items-center gap-2"><span draggable onDragStart={e=>{e.dataTransfer.setData("text/plain",b.id);setDrag(i);}} onDragEnd={()=>setDrag(-1)} className="cursor-grab p-1 text-muted-foreground"><GripVertical size={18}/></span>
        <strong className="mr-auto">{labels[b.type]}</strong>
        <Button variant="ghost" size="icon-sm" disabled={i===0} aria-label="위로" onClick={()=>move(i,i-1)}><ArrowUp/></Button>
        <Button variant="ghost" size="icon-sm" disabled={i===day.blocks.length-1} aria-label="아래로" onClick={()=>move(i,i+1)}><ArrowDown/></Button>
        <Button variant="ghost" size="icon-sm" aria-label="블록 삭제" onClick={()=>edit({blocks:day.blocks.filter(x=>x.id!==b.id)})}><Trash2/></Button>
      </div>
      <BlockFields b={b} course={course} update={patch=>edit({blocks:day.blocks.map(x=>x.id===b.id?{...x,...patch}:x)})}/>
    </div>)}
    <div className="flex gap-2"><select className={input} value={kind} aria-label="블록 유형" onChange={e=>setKind(e.target.value as Kind)}>
      {Object.entries(labels).filter(([k])=>k!=="intent"||n===1).map(([k,label])=><option key={k} value={k}>{label}</option>)}
    </select><Button disabled={day.blocks.length>=40} onClick={()=>{
      const blocks=day.blocks.slice(),i=blocks.findIndex(b=>b.type==="mission");
      blocks.splice(i<0?blocks.length:i,0,block(kind,({login:"카카오로 로그인",intent:"참석 예약",mission:"미션 완료하기"} as Partial<Record<Kind,string>>)[kind]));
      edit({blocks});
    }}><Plus/>블록 추가</Button></div>
  </section>;
}
