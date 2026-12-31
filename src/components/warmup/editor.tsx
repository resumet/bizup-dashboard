"use client";

import {createContext,useContext,useState,type ReactNode} from "react";
import {ArrowDown,ArrowUp,GripVertical,Plus,Trash2,Upload} from "lucide-react";
import {Button} from "@/components/ui/button";
import {toast} from "@/components/ui/toast";
import {block,choices,responses,labels,localTime,numbers,safeUrl,type Block,type Draft,type Kind} from "@/lib/warmup/model";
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
        {b.type==="objective"&&<label className="flex shrink-0 items-center gap-1 text-sm"><input name={"answer-"+b.id} type="radio" checked={b.correctIndex===i} onChange={()=>update({correctIndex:i})}/>정답</label>}
        {b.type==="vote"&&<strong>{i?"B":"A"}</strong>}
        <input value={option} className={input} aria-label={"선택지 "+(i+1)} maxLength={160} onChange={e=>update({options:b.options.map((v,j)=>i===j?e.target.value:v)})}/>
        {b.options.length>2&&<Button variant="ghost" size="icon" aria-label="선택지 삭제" onClick={()=>update({options:b.options.filter((_,j)=>j!==i),correctIndex:b.correctIndex===undefined?undefined:b.correctIndex===i?undefined:b.correctIndex>i?b.correctIndex-1:b.correctIndex})}><Trash2/></Button>}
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
    {b.type==="objective"&&<input className={input} value={b.explanation??""} maxLength={1000} placeholder="정답 해설 (선택)" onChange={e=>update({explanation:e.target.value})}/>}
    {b.type==="vote"&&<>
      {b.voteRows?.map((row,i)=><div key={i} className="flex items-center gap-2">
        {(["label","a","b"] as const).map(k=><input key={k} placeholder={k==="label"?"비교 항목":k.toUpperCase()} maxLength={k==="label"?80:240} className={input} value={row[k]} onChange={e=>update({voteRows:b.voteRows?.map((r,j)=>i===j?{...r,[k]:e.target.value}:r)})}/>)}
        <Button variant="ghost" size="icon-sm" aria-label="비교 행 삭제" onClick={()=>update({voteRows:b.voteRows?.filter((_,j)=>i!==j)})}><Trash2/></Button>
      </div>)}
      <Button variant="outline" size="sm" disabled={b.voteRows?.length===20} onClick={()=>update({voteRows:[...(b.voteRows??[]),{label:"",a:"",b:""}]})}>비교 행 추가</Button>
    </>}
    {b.type==="quiz"&&<div className="flex gap-2">
      <select className={input+" max-w-28"} aria-label="정답" value={b.answer} onChange={e=>update({answer:e.target.value as "O"|"X"})}><option value="O">정답 O</option><option value="X">정답 X</option></select>
      <input className={input} value={b.explanation} placeholder="해설" onChange={e=>update({explanation:e.target.value})}/>
    </div>}
    {!t&&responses.includes(b.type)&&<details><summary className="cursor-pointer text-sm text-muted-foreground">응답 설정</summary>
    <label className="flex items-center gap-3 text-sm">분석 항목
      <select className={input+" flex-1"} value={b.field} onChange={e=>update({field:e.target.value})}>
        {Object.entries({"":"기타",experience_level:"경험 수준",primary_pain_point:"주요 고민",customer_type:"고객 유형",difficult_stage:"어려운 단계",objection:"장애물",question:"질문",quiz_answer:"퀴즈",selected_product:"상품 투표",practice_choice:"실습 선택",product_candidate:"상품 후보",product_problem:"구매자 불편",quick_mission:"간편 미션"}).map(([k,t])=><option key={k} value={k}>{t}</option>)}
      </select></label>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={b.required} onChange={e=>update({required:e.target.checked})}/>미션 완료에 필수</label>
    </details>}
    {["video","intent"].includes(b.type)&&<label><input type="checkbox" checked={b.required} onChange={e=>update({required:e.target.checked})}/> 미션 완료에 필수</label>}
  </div>;
}

export function Editor({draft,course,update,n,select,children}:{draft:Draft;course:string;update:(d:Draft)=>void;n:number;select:(n:number)=>void;children?:ReactNode}){
  const [kind,setKind]=useState<Kind>("single");
  const [drag,setDrag]=useState(-1);
  const day=draft.days.find(d=>d.n===n)!;
  function edit(patch:Partial<typeof day>){update({...draft,days:draft.days.map(d=>d.n===n?{...d,...patch}:d)});}
  const questions=day.blocks.filter(b=>responses.includes(b.type));
  const body=day.blocks.find(b=>b.type==="text");
  const extras=day.blocks.filter(b=>b!==body&&!responses.includes(b.type)&&b.type!=="mission");
  const patch=(b:Block,part:Partial<Block>)=>edit({blocks:day.blocks.map(x=>x===b?{...b,...part}:x)});
  function add(type:Kind){
    const next=block(type,type==="login"?"카카오로 로그인":type==="intent"?"참석 예약":"");
    if(type==="question"){next.required=true;next.field="question";}
    const blocks=day.blocks.slice();
    const i=blocks.findIndex(b=>b.type==="mission");
    blocks.splice(i<0?blocks.length:i,0,next);
    edit({blocks});
  }
  function move(from:number,to:number){
    if(from===to||from<0||to<0||to>=questions.length)return;
    const sorted=questions.slice();sorted.splice(to,0,...sorted.splice(from,1));
    let index=0;
    edit({blocks:day.blocks.map(b=>responses.includes(b.type)?sorted[index++]:b)});
  }
  function remove(b:Block){edit({blocks:day.blocks.filter(x=>x!==b)});}
  const full=day.blocks.length>=40;
  const mission=day.blocks.find(b=>b.type==="mission");
  return <section className={box+" space-y-5"}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">7일 콘텐츠</h2>
      <div className="flex flex-wrap gap-1">{numbers.map(i=><Button key={i} variant={n===i?"default":"outline"} size="sm" aria-pressed={n===i} onClick={()=>select(i)}>D-{i}</Button>)}</div>
    </div>
    <QuestionImport draft={draft} n={n} update={update}/>
    <label className="block font-semibold">제목<input aria-label="미션 제목" className={input+" mt-2"} value={day.title} maxLength={100} onChange={e=>edit({title:e.target.value})}/></label>
    <label className="block font-semibold">본문<textarea className={input+" mt-2"} rows={6} maxLength={4000} disabled={!body&&full} value={body?.text??""}
      onChange={e=>{const text=e.target.value;if(!text&&body)remove(body);else if(body)patch(body,{text});else edit({blocks:[block("text",text),...day.blocks]});}}/></label>
    <section className="space-y-3">
      <h3 className="font-semibold">질문</h3>
      {questions.map((b,i)=><div key={b.id} className={"space-y-2 rounded-xl border p-3 "+(drag===i?"opacity-50":"")}
        onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(drag,i);setDrag(-1);}}>
        <div className="flex items-center gap-1 text-sm">
          <span draggable onDragStart={e=>{e.dataTransfer.setData("text/plain",b.id);setDrag(i);}} onDragEnd={()=>setDrag(-1)} className="cursor-grab"><GripVertical size={16}/></span>
          <strong className="mr-auto">{i+1}. {labels[b.type]}</strong>
          <Button size="icon-sm" variant="ghost" aria-label="위로" disabled={!i} onClick={()=>move(i,i-1)}><ArrowUp/></Button>
          <Button size="icon-sm" variant="ghost" aria-label="아래로" disabled={i===questions.length-1} onClick={()=>move(i,i+1)}><ArrowDown/></Button>
          <Button size="icon-sm" variant="ghost" aria-label="질문 삭제" onClick={()=>remove(b)}><Trash2/></Button>
        </div>
        <BlockFields b={b} course={course} update={part=>patch(b,part)}/>
      </div>)}
      <div className="flex gap-2"><select aria-label="질문 유형" className={input} value={kind} onChange={e=>setKind(e.target.value as Kind)}>
        {(["objective","question","single","multi","quiz","vote"] as const).map(k=><option key={k} value={k}>{labels[k]}</option>)}
      </select><Button disabled={full} onClick={()=>add(kind)}><Plus/>질문 추가</Button></div>
    </section>
    {day.responseTitle!==undefined&&<label className="block">응답 완료 제목<input className={input} value={day.responseTitle} maxLength={200} onChange={e=>edit({responseTitle:e.target.value})}/></label>}
    <label className="block font-semibold">응답 완료<textarea rows={3} className={input+" mt-2"} placeholder="응답 제출 후 보여줄 문구" maxLength={4000} value={day.responseMessage??""} onChange={e=>edit({responseMessage:e.target.value})}/></label>
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">미션 완료</h3>
      <label className="block text-sm">버튼 문구<input className={input} maxLength={100} value={mission?.text??"미션 완료하기"} onChange={e=>mission&&patch(mission,{text:e.target.value})}/></label>
      {day.completionTitle!==undefined&&<label className="block">미션 완료 제목<input className={input} value={day.completionTitle} maxLength={200} onChange={e=>edit({completionTitle:e.target.value})}/></label>}
      <div className="text-sm">완료 화면 이미지<Picture course={course} url={day.completionImage??""} update={completionImage=>edit({completionImage})}/></div>
      <label className="block text-sm">완료 화면 안내 문구<textarea aria-label="미션 완료 문구" className={input} rows={3} maxLength={4000} value={day.completion??""} onChange={e=>edit({completion:e.target.value})}/></label>
    </section>
    <details className="space-y-3 border-t pt-4 text-sm">
      <summary className="cursor-pointer font-semibold">추가 설정</summary>
      <label className="block">공개 시각 (한국시간)<input disabled={!course} type="datetime-local" className={input} value={localTime(day.unlock)} onChange={e=>{if(e.target.value)edit({unlock:new Date(e.target.value+"+09:00").toISOString()});}}/></label>
      <label className="block">단톡방 발송 문구<textarea aria-label="단톡방 발송 문구" className={input} rows={8} maxLength={10000} value={day.chat??""} onChange={e=>edit({chat:e.target.value})}/></label>
      {day.assetNotes&&<details><summary>미디어 제작 메모</summary><p className="whitespace-pre-line">{day.assetNotes}</p></details>}
      {children}
      {extras.map(b=><div key={b.id} className="rounded-xl border p-3">
        <div className="flex items-center justify-between"><strong>{labels[b.type]}</strong>
          <Button variant="ghost" size="icon-sm" aria-label="항목 삭제" onClick={()=>remove(b)}><Trash2/></Button></div>
        <BlockFields b={b} course={course} update={part=>patch(b,part)}/>
      </div>)}
      <div className="flex flex-wrap gap-2">{(["video","image","button","comparison","login","intent"] as const).filter(k=>k!=="intent"||n===1).map(k=>
        <Button key={k} size="sm" variant="outline" disabled={full||(["login","intent"].includes(k)&&extras.some(b=>b.type===k))} onClick={()=>add(k)}>{labels[k]} 추가</Button>)}</div>
    </details>
  </section>;
}
