"use client";
import {useEffect,useState} from "react";
import {Download,RefreshCw} from "lucide-react";
import {Button} from "@/components/ui/button";
import {toast} from "@/components/ui/toast";
import {ko,percent,numbers,localTime,statuses,type Snapshot} from "@/lib/warmup/model";
import {exportHeaders,exportLine,funnel} from "@/lib/warmup/analytics";
import type {Participant,Report} from "@/lib/warmup/report";
import {api,box,input,message,table,type IndexData} from "./client";

const stamp=(date:string)=>localTime(date).replace("T"," ");
const yes=(value:unknown)=>value?"O":"—";
async function download(rows:Participant[],title:string){
  try{
    const {default:write}=await import("write-excel-file/browser");
    await write([exportHeaders.map(value=>({value,fontWeight:"bold" as const})),...rows.map(p=>exportLine(title,p).map(value=>typeof value==="number"?{value,format:"#,##0"}:value))],
      {sheet:"예열 참여자",stickyRowsCount:1,columns:exportHeaders.map((h,i)=>({width:i<3?40:h.startsWith("D-")?9:21}))})
      .toFile(title.replace(/[\\/:*?"<>|]/g,"_").slice(0,80)+"_예열 참여자.xlsx");
  }catch{toast("엑셀 파일을 만들지 못했습니다.",{tone:"error"});}
}

function People({report,title,allow}:{report:Report;title:string;allow:boolean}){
  const [filters,set]=useState<Record<string,string>>({});
  const [limit,more]=useState(50);
  const groups:Record<string,string[]>={"온도":["HOT","WARM","COLD"],"식별":["카카오","익명"],"참여일":["0","1","2","3","4","5","6","7"],"질문":["있음","없음"],"예약":["있음","없음"],"출석":["있음","없음"],"구매":["있음","없음"]};
  const people=report.people.filter(p=>{
    const fields:Record<string,string>={"온도":p.temperature,"식별":p.user?"카카오":"익명","참여일":String(p.opened.length),"질문":p.messages.length?"있음":"없음","예약":p.intent?"있음":"없음","출석":p.attended?"있음":"없음","구매":p.amount?"있음":"없음"};
    return Object.entries(filters).every(([k,v])=>!v||fields[k]===v);
  });
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end gap-2">{Object.entries(groups).map(([k,values])=><label key={k}>{k}
      <select className={input} value={filters[k]||""} onChange={e=>{set({...filters,[k]:e.target.value});more(50);}}><option value="">전체</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>)}
      <span className="ml-auto py-2">{ko(people.length)}명</span>
      {allow&&<Button variant="outline" onClick={()=>download(people,title)}><Download/>엑셀 다운로드</Button>}
    </div>
    <div className="overflow-auto rounded-xl border"><table className={table}><thead><tr>{["고객","ID 상태","참여 / 완료","점수","온도","주요 고민","질문","참석 의향","실제 출석","구매 금액","최근 방문"].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{people.slice(0,limit).map(p=><tr key={p.id}><td className="font-medium">{p.name}{p.phone&&<div className="text-muted-foreground">{p.phone}</div>}</td><td>{p.user?"카카오":"익명"}</td>
        <td>{p.opened.length}일 / {p.done.length}일</td><td>{ko(p.score)}</td><td className={p.temperature==="HOT"?"font-bold text-red-600":p.temperature==="WARM"?"text-amber-700":"text-blue-700"}>{p.temperature}</td>
        <td>{p.fields.primary_pain_point?.join(", ")||"—"}</td><td>{ko(p.messages.length)}건</td><td>{yes(p.intent)}</td><td>{yes(p.attended)}</td><td>{p.conversions.length?<details><summary className="cursor-pointer">{ko(p.amount)}원</summary>{p.conversions.map((e,i)=><div key={i}>{e.day} · {e.event_name==="purchase"?ko(e.amount)+"원":"출석"}</div>)}</details>: "—"}</td><td>{stamp(p.last)}</td></tr>)}</tbody>
    </table></div>
    {!people.length&&<p className="py-6 text-center text-muted-foreground">조회된 참여자가 없습니다.</p>}
    {people.length>limit&&<Button variant="outline" onClick={()=>more(limit+50)}>더 보기</Button>}
  </section>;
}
function Analytics({report:r,published}:{report:Report;published?:Snapshot|null}){
  const p=r.people,m=r.metrics,days=funnel(p,published?.days);
  const kpis:[string,number][]=[["순 방문자",m.visitors],["D-7 시작",days[0].opened],["오늘 참여",p.filter(x=>x.today).length],["완주",p.filter(x=>x.done.length===7).length],["로그인",m.identified],["HOT",m.hot],["참석 의향",m.intent],["실제 출석",m.attended],["구매",m.paid]];
  const worst=days.filter(d=>d.drop>0).sort((a,b)=>b.drop-a.drop)[0];
  const segments:[string,Participant[]][]=[...["HOT","WARM","COLD"].map(t=>[t,p.filter(x=>x.temperature===t)] as [string,Participant[]]),
    ["7일 완주",p.filter(x=>x.done.length===7)],["로그인",p.filter(x=>x.user)],["질문 작성",p.filter(x=>x.messages.length)],["실제 참석",p.filter(x=>x.attended)]];
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">{kpis.map(([name,value])=><div key={name} className={box}>
      {name}<div className="mt-2 flex items-baseline justify-between gap-1"><strong className="text-xl">{ko(value)}명</strong>{name!=="순 방문자"&&<span className="text-muted-foreground">{percent(value,m.visitors)}</span>}</div></div>)}</div>
    <div className="grid gap-4 xl:grid-cols-2"><section className={box+" overflow-auto"}><h3 className="mb-4 text-base font-semibold">일차별 참여와 이탈</h3>
      <table className={table}><thead><tr>{["일차","참여","방문 대비","완료","연속 참여","전 단계 이탈률"].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{days.map(d=><tr key={d.n}><td>D-{d.n}</td>{d.locked?<td colSpan={5}>공개 예정</td>:<><td>{ko(d.opened)}명</td><td>{percent(d.opened,m.visitors)}</td><td>{ko(d.done)}명</td><td>{ko(d.through)}명</td>
          <td className={worst===d?"font-bold text-red-600":""}>{percent(d.from-d.through,d.from)}</td></>}</tr>)}</tbody></table></section>
      <section className={box+" overflow-auto"}><h3 className="mb-4 text-base font-semibold">참여 그룹별 전환</h3>
        <table className={table}><thead><tr>{["그룹","인원","출석률","구매율","구매액"].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>
          {segments.map(([name,group])=><tr key={name}><td>{name}</td><td>{ko(group.length)}명</td><td>{percent(group.filter(x=>x.attended).length,group.length)}</td>
            <td>{percent(group.filter(x=>x.amount).length,group.length)}</td><td>{ko(group.reduce((sum,x)=>sum+x.amount,0))}원</td></tr>)}
        </tbody></table></section></div>
    <div className="grid gap-4 lg:grid-cols-3">
      {[["primary_pain_point","D-7 주요 고민"],["objection","D-2 장애물"],...(published?.days.flatMap(day=>day.blocks.flatMap(b=>b.type==="comparison"&&b.comparison?[
        ["product_"+b.id,"D-"+day.n+" "+b.text],["reason_"+b.id,"D-"+day.n+" "+b.comparison.reason],
      ]:[]))??[])].map(([field,title])=>{
        const answers=p.filter(x=>x.fields[field]?.length);
        const counts=new Map<string,number>();for(const a of answers)for(const k of a.fields[field])counts.set(k,(counts.get(k)||0)+1);
        return <section key={field} className={box}><h3 className="mb-4 text-base font-semibold">{title}</h3>
          {!answers.length&&"아직 응답이 없습니다."}
          {[...counts].sort((a,b)=>b[1]-a[1]).map(([label,count])=><div className="mb-3" key={label}><div className="flex justify-between gap-3"><span>{label}</span><strong>{ko(count)}명 · {percent(count,answers.length)}</strong></div><progress value={count} max={answers.length} className="w-full accent-blue-600"/></div>)}</section>;
      })}
      <section className={box}><h3 className="mb-4 text-base font-semibold">단톡방 링크별 순 방문자</h3>{numbers.map(n=><div key={n} className="flex justify-between border-t py-2">D-{n}<strong>{ko(r.links.find(l=>l.source==="kakao_d"+n)?.count??0)}명</strong></div>)}</section>
    </div>
  </div>;
}

export function Results({id,title,tab,permissions,published}:{published?:Snapshot|null;id:string;title:string;tab:string;permissions:IndexData["permissions"]}){
  const [data,setData]=useState<Report>();
  const [retry,setRetry]=useState(0);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    api<Report>("/"+id+"/report").then(r=>{if(!cancelled)setData(r);}).catch(e=>{if(!cancelled)setError(message(e));});
    return ()=>{cancelled=true;};
  },[id,retry]);
  async function change(q:Report["questions"][number],status:string){
    setBusy(true);
    try{
      await api("/"+id+"/questions","PATCH",{id:q.id,visitor:q.visitor,status});
      setData(old=>old&&({...old,questions:old.questions.map(item=>item===q?{...q,status}:item)}));
      toast("질문 상태를 변경했습니다.");
    }catch(e){toast(message(e),{tone:"error"});}finally{setBusy(false);}
  }
  return <div className="space-y-4">
    <div className="flex items-center justify-between"><h2 className="text-lg font-bold">{tab}</h2>
      <Button variant="outline" size="sm" disabled={busy} onClick={()=>{setData(undefined);setError("");setRetry(retry+1);}}><RefreshCw/>새로고침</Button></div>
    {error?<p role="alert">{error}</p>:!data?<p>불러오는 중…</p>:tab==="참여자"?<People report={data} title={title} allow={permissions.export}/>:tab==="분석"?<Analytics report={data} published={published}/>:<>
      {!data.questions.length&&<p>등록된 질문이 없습니다.</p>}
      {data.questions.map(q=><div key={q.id+q.visitor} className={box+" flex flex-wrap items-center justify-between gap-3"}>
        <div className="min-w-0 flex-1"><strong>{q.person} · D-{q.day}</strong> <span className="text-muted-foreground">{stamp(q.date)}</span><p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{q.text}</p></div>
        <select aria-label="답변 상태" className={input+" max-w-44"} disabled={busy||!permissions.questions} value={q.status} onChange={e=>change(q,e.target.value)}>{statuses.map(s=><option key={s}>{s}</option>)}</select>
      </div>)}
    </>}
  </div>;
}
