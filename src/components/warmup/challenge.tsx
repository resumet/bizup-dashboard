"use client";

import {useEffect,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,BookOpen,Check,ExternalLink,LockKeyhole,MessageCircle} from "lucide-react";
import {toast} from "@/components/ui/toast";
import {canComplete,emptyProgress,localTime,numbers,responses,readingPath,safeUrl,type Block,type Progress,type PublicCampaign} from "@/lib/warmup/model";
import type {Action} from "@/lib/warmup/participation";
import {MissionText} from "./mission-text";
import {ChallengeVideo} from "./video";

const primary="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600";
async function send(api:string,action:Action){
  const path=action.name==="response"?"response":action.name==="mission_complete"?"mission":action.name==="attendance_intent"?"attendance-intent":"event";
  for(let attempt=0;;attempt++){
    try{
      const res=await fetch(api+"/"+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(action),keepalive:true,signal:AbortSignal.timeout(7000)});
      if(res.status>=500)throw Error();
      const value=await res.json();
      if(!res.ok)return {error:value.error||"입력을 확인해 주세요."};
      return value;
    }catch{
      if(attempt)return {error:"저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요."};
      await new Promise(resolve=>setTimeout(resolve,600));
    }
  }
}
function Prompt({block:b,selected,setSelected,disabled,feedback}:{
  block:Block;selected:string[];setSelected:(values:string[])=>void;disabled:boolean;feedback?:string;
}){
  if(b.type==="comparison"&&b.comparison){
    const t=b.comparison;
    return <section className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
      <table className="w-full table-fixed text-left text-sm leading-6">
        <caption className="pb-3 text-left text-lg font-bold">{t.title}</caption>
        <thead className="bg-slate-100"><tr>{["구분",t.a,t.b].map((v,i)=>
          <th key={i} scope="col" className={"p-2 "+(i===0?"w-1/4":"")}>{v}</th>)}</tr></thead>
        <tbody>{(t.imageA||t.imageB)&&<tr><th scope="row" className="p-2">사진</th>
          {[t.imageA,t.imageB].map((url,i)=><td key={i} className="p-1">{safeUrl(url)?<img src={url} alt={i?t.b:t.a} className="aspect-square w-full rounded-lg object-contain"/>:"—"}</td>)}</tr>}
          {t.rows.map((row,i)=><tr key={i} className="border-b border-slate-200 align-top">
            <th scope="row" className="p-2 font-medium">{row.label}</th><td className="p-2">{row.a}</td><td className="p-2">{row.b}</td>
          </tr>)}
        </tbody>
      </table>
      {t.note&&<p className="whitespace-pre-line text-sm text-slate-600">{t.note}</p>}
      <Prompt block={{...b,type:"single",text:"1. "+b.text}} disabled={disabled} selected={[selected[0]]}
        setSelected={([value])=>setSelected([value,selected[1]??""])}/>
      <Prompt block={{...b,type:"single",id:b.id+"-reason",text:"2. "+t.reason,options:t.reasons}} disabled={disabled}
        selected={[selected[1]]} setSelected={([value])=>setSelected([selected[0]??"",value])}/>
    </section>;
  }
  if(b.type==="vote")return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    <legend className="mb-3 text-lg font-bold">{b.text}{b.required&&" *"}</legend>
    <table className="w-full table-fixed border-collapse text-center [overflow-wrap:anywhere]">
      <thead><tr>{!!b.voteRows?.length&&<th className="w-1/4 border p-2">{b.voteHeaders?.[0]??"구분"}</th>}
        {(b.voteHeaders?.slice(1)??["A","B"]).map(v=><th key={v} scope="col" className="border bg-slate-50 p-2">{v}</th>)}</tr></thead>
      <tbody>{b.voteRows?.map((row,i)=><tr key={i}><th scope="row" className="border p-2">{row.label}</th><td className="border p-2">{row.a}</td><td className="border p-2">{row.b}</td></tr>)}
        <tr>{!!b.voteRows?.length&&<th className="border p-2">선택</th>}
          {b.options.map((option,i)=><td key={i} className={"border "+(selected[0]===option?"bg-blue-50 text-blue-900":"")}>
            <label className="flex min-h-16 cursor-pointer flex-col items-center justify-center gap-2 p-3">
              <input type="radio" name={b.id} checked={selected[0]===option} className="size-5 accent-blue-700" onChange={()=>setSelected([option])}/>{option}
            </label>
          </td>)}
        </tr>
      </tbody>
    </table>
    {b.note&&<p className="text-sm text-slate-600">{b.note}</p>}
  </fieldset>;
  const multi=b.type==="multi",question=b.type==="question";
  return <fieldset disabled={disabled} className="space-y-3">
    <legend className="mb-3 text-lg font-bold">{b.text}{b.required&&" *"}</legend>
    {question?<label className="block">
      <textarea className="w-full rounded-xl border bg-white p-3" maxLength={b.maxLength??1000} rows={4} placeholder={b.placeholder||"연락처 등 개인정보는 적지 마세요."}
        value={selected[0]||""} onChange={e=>setSelected([e.target.value])} />
    </label>:b.options.map((option,i)=><label key={i} className={"flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 "+(selected.includes(option)?"border-blue-500 bg-blue-50 text-blue-900":"bg-white")}>
      <input type={multi?"checkbox":"radio"} className="size-5 shrink-0 accent-blue-700" name={b.id} disabled={multi&&!selected.includes(option)&&selected.length>=(b.maxSelections??20)} checked={selected.includes(option)}
        onChange={()=>setSelected(multi?(selected.includes(option)?selected.filter(v=>v!==option):[...selected,option]):[option])}/>{option}</label>)}
    {feedback&&<p role="status" className="rounded-xl bg-blue-50 p-4 text-blue-950">{feedback}</p>}
  </fieldset>;
}

export function Challenge({campaign:c,initialDay,preview=false,onPreviewReading}:{campaign:PublicCampaign;initialDay?:number;preview?:boolean;onPreviewReading?:(id:string)=>void}){
  const api="/api/public/warmup/"+c.slug;
  const [p,setProgress]=useState<Progress>(emptyProgress);
  const [loaded,setLoaded]=useState(preview);
  const [offline,setOffline]=useState(false);
  const [day,setDay]=useState(initialDay);
  const [busy,setBusy]=useState(false);
  const [edits,setEdits]=useState<Progress["answers"]>({});
  const [marks,setMarks]=useState<Record<string,boolean>>({});
  const [feedback,setFeedback]=useState<Record<string,string>>({});
  const [finished,setFinished]=useState(false);
  const started=useRef<ReturnType<typeof send>|null>(null);
  const top=useRef<HTMLDivElement>(null);
  const today=c.days.filter(d=>!d.locked).at(-1);
  const signup=c.signupLink&&safeUrl(c.signupLink)?c.signupLink:undefined;
  const chat=c.chatLink&&safeUrl(c.chatLink)?c.chatLink:undefined;
  const actionStyle="flex min-h-13 min-w-0 items-center justify-center gap-1 rounded-xl px-1 py-3 text-sm font-semibold sm:text-base";
  const finale=p.done.length===7?c.finale:undefined;
  const current=c.days.find(d=>d.n===day);
  const blocks=current?.blocks??[];
  const prompts=blocks.filter(b=>responses.includes(b.type));
  const graded=prompts.filter(b=>b.type==="objective"||b.type==="quiz");
  const ordered=[...blocks.filter(b=>!responses.includes(b.type)&&!["mission","login","intent"].includes(b.type)),...prompts,
    ...blocks.filter(b=>["login","intent"].includes(b.type)),...blocks.filter(b=>b.type==="mission")];
  const valuesFor=(b:Block)=>edits[b.id]??p.answers[b.id]??[];
  const pending=prompts.flatMap(b=>{
    const values=valuesFor(b).map(v=>v.trim()).filter(Boolean);
    const saved=p.answers[b.id]??[];
    return values.length===saved.length&&values.every((v,i)=>b.type==="comparison"?saved[i]===v:saved.includes(v))?[]:[{b,values}];
  });
  const missing=prompts.find(b=>b.type==="multi"&&valuesFor(b).length>0&&valuesFor(b).length<(b.minSelections??1)?true:b.type==="comparison"?(b.required||valuesFor(b).length)&&valuesFor(b).filter(v=>v.trim()).length!==2:(b.required||p.answers[b.id]?.length)&&!valuesFor(b).some(v=>v.trim()));
  const locked=current?.locked;
  const version=c.version;
  useEffect(()=>{
    if(preview)return;
    let cancelled=false;
    const params=new URLSearchParams(window.location.search);
    const source=params.get("src")||"";
    const action:Action={name:"campaign_enter",version,id:crypto.randomUUID(),source:/^[a-zA-Z0-9_-]{1,64}$/.test(source)?source:"direct"};
    started.current??=send(api,action);
    void started.current.then(result=>{
      if(cancelled)return;
      if(!result.progress){setOffline(true);return;}
      setMarks(result.marks??{});setProgress(result.progress);setFeedback(result.feedback??{});setLoaded(true);
      if(params.has("login")&&!result.progress.loggedIn)toast("로그인을 마치지 못했습니다. 기존 참여 기록은 유지됩니다.",{tone:"info"});
    });
    const back=()=>{setDay(Number(location.pathname.split("/day/")[1])||undefined);setFinished(false);};
    window.addEventListener("popstate",back);
    return ()=>{window.removeEventListener("popstate",back);cancelled=true;};
  },[api,preview,version]);
  useEffect(()=>{
    if(preview||(day&&!locked))return;
    const next=c.days.find(d=>d.locked);
    if(!next)return;
    const remaining=Date.parse(next.unlock)-Date.now();
    if(remaining< -30000||remaining>2147000000)return;
    const timer=setTimeout(()=>location.reload(),Math.max(remaining+1000,30000));
    return ()=>clearTimeout(timer);
  },[c,preview,day,locked]);
  useEffect(()=>{
    if(!loaded||preview)return;
    const n=locked?undefined:day;
    void send(api,{id:crypto.randomUUID(),name:"page_view",day:n,version});
    if(n)void send(api,{id:crypto.randomUUID(),name:"day_open",day:n,version});
  },[api,day,version,loaded,locked,preview]);
  useEffect(()=>{
    if(preview||!loaded||!day||locked)return;
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries)if(e.isIntersecting){
        observer.unobserve(e.target);
        void send(api,{id:crypto.randomUUID(),version,name:"content_view",day,block:e.target.getAttribute("data-block")!});
      }
    });
    top.current?.querySelectorAll("[data-block]").forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[api,day,version,loaded,locked,preview,finished]);
  function move(n?:number){
    if(!preview)window.history.pushState(null,"","/challenge/"+c.slug+(n?"/day/"+n:"")+window.location.search);
    setDay(n);setFinished(false);top.current?.scrollIntoView({block:"start"});
  }
  async function submit(b:Block,name:Action["name"],values?:string[]){
    if(preview)return {correct:values?.[0]===(b.type==="objective"?b.options[b.correctIndex!]:b.answer),explanation:b.explanation};
    const result=await send(api,{version,id:crypto.randomUUID(),name,day,block:b.id,values});
    if(result.error&&name!=="response")toast(result.error,{tone:"error"});
    return result;
  }
  async function submitAnswers(){
    if(busy||!loaded||!pending.length||missing)return;
    setBusy(true);
    try{
      const errors:string[]=[];
      for(let i=0;i<pending.length;i+=4){
        await Promise.all(pending.slice(i,i+4).map(async ({b,values})=>{
          const result=await submit(b,"response",values);
          if(result.error){errors.push(result.error);return;}
          setProgress(old=>({...old,answers:{...old.answers,[b.id]:values}}));
          if(typeof result.correct==="boolean")setMarks(old=>({...old,[b.id]:result.correct}));
          if(b.type==="comparison"&&result.explanation)setFeedback(old=>({...old,[b.id]:result.explanation}));
          if(b.type==="quiz"||b.type==="objective")setFeedback(old=>({...old,[b.id]:(result.correct?"정답입니다. ":"아쉽게도 오답입니다. ")+(result.explanation||"")}));
        }));
      }
      if(errors.length)toast(errors[0]+" 저장되지 않은 응답만 다시 제출해 주세요.",{tone:"error"});
      else if(!preview)toast("응답을 제출했습니다.");
    }finally{setBusy(false);}
  }
  function render(b:Block){
    switch(b.type){
      case "heading":return <h3 className="text-xl font-bold">{b.text}</h3>;
      case "text":return <MissionText value={b.text} markdown={current?.markdown}/>;
      case "divider":return <hr/>;
      case "image":return safeUrl(b.url)?<img loading="lazy" src={b.url} alt={b.text} className="w-full rounded-xl"/>:null;
      case "button":return safeUrl(b.url)?<a className={primary} href={b.url} target="_blank" rel="noopener noreferrer">{b.text}</a>:null;
      case "video":return safeUrl(b.url)?<><ChallengeVideo url={b.url} text={b.text} onProgress={async name=>{
        if(!loaded)return;
        const result=await submit(b,name);
        if(name==="video_70"&&!result.error)setProgress(old=>({...old,videos:[...old.videos,b.id]}));
      }}/>{b.required&&<p className="mt-2">{p.videos.includes(b.id)?"시청 완료":"영상을 70% 이상 시청해 주세요."}</p>}</>:null;
      case "login":return p.loggedIn?<p className="font-semibold">카카오 계정 연결됨</p>:<form action={api+"/login?day="+day+"&version="+version} method="post" onSubmit={event=>{
        if(preview){event.preventDefault();setProgress(old=>({...old,loggedIn:true}));}
      }}>
        <input type="hidden" name="block" value={b.id}/>
        <button disabled={!loaded||busy||(!c.loginReady&&!preview)} className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#fee500] px-3 py-3 font-semibold text-black disabled:bg-slate-100">
          <MessageCircle size={20} fill="currentColor"/>{c.loginReady||preview?b.text:"카카오 로그인 준비 중"}</button>
        <p className="mt-3 text-slate-600">로그인하면 이름, 전화번호, 이메일로 참여 기록을 연결하고 출석·구매 여부를 확인합니다.</p>
      </form>;
      case "intent":return <button disabled={!loaded||busy||p.intent} className={primary} onClick={async()=>{
        setBusy(true);const r=await submit(b,"attendance_intent");setBusy(false);
        if(!r.error){setProgress(old=>({...old,intent:true}));if(!preview)toast("참석을 예약했습니다.");}
      }}>{p.intent?"참석 예약 완료":b.text}</button>;
      case "mission":return <>{current&&(pending.length>0||!canComplete(current,p))&&<p className="mb-2 text-slate-600">{pending.length?"응답을 먼저 제출해 주세요.":"필수 항목을 먼저 완료해 주세요."}</p>}
        <button className={primary} disabled={!loaded||busy||pending.length>0||!current||(!p.done.includes(current.n)&&!canComplete(current,p))} onClick={async()=>{
          if(!current)return;
          if(!p.done.includes(current.n)){
            setBusy(true);const r=await submit(b,"mission_complete");setBusy(false);
            if(r.error)return;
            setProgress(old=>({...old,done:[...old.done,current.n]}));
            if(!preview)toast("미션을 완료했습니다.");
          }
          setFinished(true);top.current?.scrollIntoView();
        }}>{current&&p.done.includes(current.n)?"완료 기록 보기":b.text}<ArrowRight size={18}/></button></>;
      default:return <Prompt block={b} disabled={!loaded||busy} selected={valuesFor(b)}
        setSelected={values=>setEdits(old=>({...old,[b.id]:values}))}
        feedback={current?.showFeedback===false||pending.some(item=>item.b.id===b.id)?undefined:feedback[b.id]}/>;
    }
  }
  return <div ref={top} className="mx-auto min-h-full w-full max-w-[600px] break-keep bg-white px-5 pb-10 pt-5 text-base text-slate-950 [overflow-wrap:anywhere]">
    <header className="mb-6 flex items-center justify-between gap-2 font-bold">
      {day&&<button type="button" aria-label="챌린지 홈으로 돌아가기" title="챌린지 홈으로 돌아가기" className="flex min-h-11 min-w-11 items-center gap-1 rounded-full hover:bg-slate-100" onClick={()=>move()}><ArrowLeft size={finished?24:18}/>{!finished&&"챌린지 홈"}</button>}
      <span className="ml-auto text-blue-700">{loaded?p.done.length+"/7 완료":"기록 확인 중"}</span>
    </header>
    {offline&&<p role="alert" className="mb-4 rounded-xl bg-amber-50 p-4">참여 기록을 불러오지 못했습니다. <button className="underline" onClick={()=>location.reload()}>다시 시도</button></p>}
    {!current?<div className="space-y-5">
      <h1 className="text-3xl font-bold leading-tight">{c.title}</h1>
      {(safeUrl(c.cover)||(preview&&c.cover.startsWith("/api/course-operations/")))&&<img src={c.cover} alt={c.title} className="max-h-80 w-full rounded-2xl object-cover"/>}
      {c.subtitle&&<p>{c.subtitle}</p>}
      {c.homeTitle&&<h2 className="text-xl font-bold">{c.homeTitle}</h2>}
      <MissionText value={c.intro} markdown={!!c.homeTitle}/>
      <div className="rounded-2xl bg-blue-50 p-4 leading-7"><strong>{c.instructor} · {c.course}</strong><br/>무료특강 {localTime(c.eventAt).replace("T"," ")} (한국시간)</div>
      <div className="grid grid-cols-7 gap-1">{numbers.map(n=><div key={n} className={"h-2 rounded "+(p.done.includes(n)?"bg-blue-600":"bg-slate-100")}/>)}</div>
      {today?<button className={primary} onClick={()=>move(today.n)}>{c.cta}<ArrowRight size={18}/></button>:<p>첫 미션은 {localTime(c.days[0].unlock).replace("T"," ")}에 공개됩니다.</p>}
      <div className="divide-y">{c.days.map(d=><button key={d.n} disabled={d.locked} onClick={()=>move(d.n)}
        className="flex min-h-16 w-full items-center gap-3 py-3 text-left disabled:text-slate-500">
        <strong className="w-10 shrink-0">D-{d.n}</strong><span className="flex-1">{d.locked?localTime(d.unlock).slice(5).replace("T"," ")+" 공개":d.title}</span>
        {today?.n===d.n&&<strong className="text-blue-700">오늘</strong>}{d.locked?<LockKeyhole size={18}/>:p.done.includes(d.n)?<Check className="text-blue-700"/>:<ArrowRight size={18}/>}</button>)}</div>
    </div>:current.locked?<p>{localTime(current.unlock).replace("T"," ")}에 공개됩니다.</p>:finished?<div className="space-y-6 py-10 text-center">
      <Check className="mx-auto size-14 rounded-full bg-blue-100 p-3 text-blue-700"/>
      <h1 className="text-2xl font-bold">{p.done.length===7?finale?.title||"7일 챌린지 완주!":current.completionTitle||"D-"+current.n+" 미션 완료"}</h1>
      {safeUrl(finale?.image??current.completionImage??"")&&<img src={finale?.image??current.completionImage} alt={finale?.alt||current.completionAlt||"미션 완료"} className="mx-auto h-auto w-full rounded-xl"/>}
      {(finale?.message||current.completion)&&<MissionText value={finale?.message||current.completion||""} markdown={current.markdown}/>}
      <p>무료특강 {localTime(c.eventAt).replace("T"," ")}</p>
      {(signup||chat)&&<div className={"grid gap-2 "+(signup&&chat?"grid-cols-2":"grid-cols-1")}>
        {signup&&<a href={signup} target="_blank" rel="noopener noreferrer"
          className={actionStyle+" bg-blue-700 text-white hover:bg-blue-800"}>무료특강 신청</a>}
        {chat&&<a href={chat} target="_blank" rel="noopener noreferrer"
          className={actionStyle+" bg-[#fee500] text-black hover:bg-[#f5dc00]"}>
          <MessageCircle size={17} fill="currentColor" aria-hidden="true"/>카톡방 참여
        </a>}
      </div>}
    </div>:<article key={current.n} className="space-y-7">
      <h1 className="text-2xl font-bold">D-{current.n} · {current.title}</h1>
      {current.blocks.some(b=>b.field==="quick_mission")&&<p>직접 실습하거나 간편 미션에 답한 뒤 응답을 제출해 주세요.</p>}
      {ordered.map(b=><div key={b.id} data-block={b.id} className="space-y-5">
        {b.type==="mission"&&!!current.readings?.length&&<section className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2">
          <h2 className="flex items-center gap-2 py-2 font-bold"><BookOpen size={18}/>추천 읽을거리</h2>
          <ul className="divide-y divide-slate-200">{current.readings.map(reading=>{
            const link="flex min-h-12 w-full items-center justify-between gap-3 py-3 text-left text-[15px] font-medium text-blue-700 hover:underline";
            return <li key={reading.id}>{preview
              ?<button className={link} onClick={()=>onPreviewReading?.(reading.id)}>{reading.title}<ArrowRight size={16} className="shrink-0"/></button>
              :<a className={link} target="_blank" rel="noopener noreferrer" href={readingPath(c.slug,reading.id)}>{reading.title}<ExternalLink size={16} className="shrink-0"/></a>}
            </li>;
          })}</ul>
        </section>}
        {render(b)}
        {prompts.at(-1)?.id===b.id&&<div className="space-y-2">
          {loaded&&missing&&<p className="text-sm text-slate-600">{missing.type==="comparison"?"상품과 선택 이유를 모두 선택해 주세요.":missing.required?"필수 질문에 모두 답해 주세요.":"이미 제출한 응답은 비워 둘 수 없습니다."}</p>}
          <button type="button" className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-50"
            disabled={!loaded||busy||!!missing||!pending.length} onClick={submitAnswers}>
            {!pending.length&&prompts.some(item=>p.answers[item.id]?.length)?"제출 완료":current.submitLabel||"응답 제출하기"}
          </button>
          {!busy&&!pending.length&&!missing&&current.responseMessage&&prompts.some(q=>p.answers[q.id]?.length)&&<div role="status" className="space-y-2 rounded-xl bg-blue-50 p-4 text-blue-950">
            {current.responseTitle&&<strong>{current.responseTitle}</strong>}
            {current.showScore&&graded.length>0&&graded.every(b=>b.id in marks)&&<p>{graded.length}문항 중 {graded.filter(b=>marks[b.id]).length}문항 정답</p>}
            <MissionText value={current.responseMessage} markdown={current.markdown}/>
          </div>}
          {prompts.map(q=>q.type==="comparison"&&feedback[q.id]&&!pending.some(item=>item.b.id===q.id)&&
            <aside key={q.id} role="status" className="rounded-xl bg-blue-50 p-4 text-blue-950">
              <strong>강사 해설</strong><p className="mt-2 whitespace-pre-line leading-7">{feedback[q.id]}</p>
            </aside>)}
        </div>}
      </div>)}
    </article>}
    <footer className="mt-10 border-t pt-5 text-center text-slate-600"><a href={preview?"https://bizupclass.net/public/policies/privacy":"/public/policies/privacy"} target="_blank" rel="noopener noreferrer" className="underline">개인정보 보호방침</a><p className="mt-2 text-sm font-semibold">비즈업클래스</p></footer>
  </div>;
}
