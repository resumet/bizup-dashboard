"use client";
import {MarkdownUpload} from "@/components/warmup/markdown-upload";

import {useEffect,useRef,useState} from "react";
import {ArrowLeft,Copy,ExternalLink,Link2,Plus,Save,Smartphone} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogTitle} from "@/components/ui/dialog";
import {toast} from "@/components/ui/toast";
import {isSelectableCourse} from "@/lib/course-operations/course-status";
import {sortByNearestWebinar} from "@/lib/course-operations/webinar-proximity";
import {ko,localTime,numbers,states,statusAt,defaultTitle,template,unlockAt,type Campaign,type Course,type Draft} from "@/lib/warmup/model";
import {Challenge} from "./challenge";
import {api,box,input,message,table,type IndexData} from "./client";
import {courseBannerUrl} from "@/lib/course-operations/banner";
import {campaignShare,safeUrl} from "@/lib/warmup/model";
import {Editor,Picture,UploadState} from "./editor";
import {Results} from "./results";
import {WarmupAiLink} from "./ai-link";
import {readingReady} from "@/lib/warmup/model";
import {ReadingEditor} from "./reading-editor";
import {ReadingArticle} from "./reading";
import type {Reading} from "@/lib/warmup/model";

type Editing=Pick<Campaign,"course_id"|"slug"|"draft">&Partial<Campaign>;
const label=(c:Course)=>[c.instructor_name,c.name,c.cohort&&c.cohort.replace(/기$/,"")+"기"].filter(Boolean).join(" · ");
function rebase(draft:Draft,c:Course,clone=false):Draft{
  return {...draft,days:draft.days.map(d=>({...d,unlock:unlockAt(c.free_webinar_at!,d.n),
    readings:clone?d.readings?.map(r=>({...r,id:crypto.randomUUID()})):d.readings,
    blocks:clone?d.blocks.map(b=>({...b,id:crypto.randomUUID()})):d.blocks}))};
}
async function copy(value:string,kind="주소"){
  try{await navigator.clipboard.writeText(value);toast(kind+"를 복사했습니다.");}
  catch{toast(kind+"를 선택해 직접 복사해 주세요.",{tone:"error"});}
}
function ChatNotice({title,url,state}:{title:string;url:string;state:Campaign["status"]}){
  const notice=`📌 무료특강이 끝나고 “아, 이걸 물어볼걸!” 하고 후회한 적 있으세요?

이번엔 질문 1개를 미리 준비해 오세요.
〈${title}〉에서 하루에 미션 1개씩, 딱 7일만 함께해요.

미션을 먼저 해보면 내가 어디서 막히는지 알게 돼요. 그냥 들었다면 지나쳤을 설명이 내 문제를 푸는 힌트가 됩니다.

✅ 매일 미션 1개를 끝내고 완료 버튼 누르기
✅ 막힌 부분은 한 줄로 적어두기
✅ 마지막 7일차까지 빠짐없이 참여하기

하루 놓치셨어도 괜찮아요. 빠진 미션부터 이어서 해보세요. 7일차까지 해보고 오시면 무료특강에서 훨씬 더 많은 걸 얻어 가실 수 있어요. 🙌

👇 오늘의 미션 시작하기
${url}?src=kakao_notice`;
  return <div className="space-y-3 border-t pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">단톡방 참여 안내문</h3>
      <Button type="button" onClick={()=>copy(notice,"링크가 포함된 안내 문구")}><Copy/>안내문과 링크 복사</Button>
    </div>
    {state!=="published"&&<p className="text-sm text-amber-700">현재 공개 전이거나 종료된 캠페인입니다. 게시 상태를 확인한 후 공유해 주세요.</p>}
    <div className="select-text whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-4 leading-6">{notice}</div>
  </div>;
}
export function Manager({initialCourseId}:{initialCourseId?:string}){
  const [index,setIndex]=useState<IndexData>();
  const [error,setError]=useState("");
  const [edit,setEdit]=useState<Editing>();
  const savedCampaign=useRef<Pick<Campaign,"id"|"revision">|null>(null);
  const [tab,setTab]=useState("콘텐츠 편집");
  const [n,setN]=useState(7);
  const [previewDay,setPreviewDay]=useState(0);
  const [previewReading,setPreviewReading]=useState<Reading>();
  const [busy,setBusy]=useState(false);
  const [dirty,setDirty]=useState(false);
  const [modal,setModal]=useState("");
  const [schedule,setSchedule]=useState("");
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let stale=false;
    api<IndexData>().then(r=>{
      if(stale)return;
      setIndex(r);
      if(!initialCourseId||revision!==0||!r.permissions.edit)return;
      const target=r.courses.find(c=>c.id===initialCourseId);
      if(!target||!isSelectableCourse(target)||!target.free_webinar_at){
        toast("이 강의의 진행 상태와 무료특강 일시를 확인해 주세요.",{tone:"info"});
      }else if(!r.rows.some(row=>row.course_id===initialCourseId)){
        setEdit({course_id:target.id,slug:"",draft:template(target)});
        setDirty(true);
      }
    }).catch(e=>{if(!stale)setError(message(e));});
    return ()=>{stale=true;};
  },[revision,initialCourseId]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  if(error)return <div role="alert">{error} <Button onClick={()=>{setError("");refresh(revision+1);}}>다시 시도</Button></div>;
  if(!index)return <p>캠페인을 불러오는 중…</p>;
  const data=index;
  const canEdit=data.permissions.edit;
  const courses=data.courses.filter(c=>isSelectableCourse(c)&&!!c.free_webinar_at);
  const course=data.courses.find(c=>c.id===edit?.course_id);
  function patch(part:Partial<Editing>){setEdit(old=>old&&({...old,...part}));setDirty(true);}
  function modify(part:Partial<Draft>){setEdit(old=>old&&({...old,draft:{...old.draft,...part}}));setDirty(true);}
  function list(){
    setEdit(undefined);setDirty(false);setModal("");refresh(revision+1);
  }
  function newCampaign(source?:Editing){
    savedCampaign.current=null;
    const targetId=source?.course_id??initialCourseId;
    const first=targetId?courses.find(c=>c.id===targetId):courses[0];
    if(!first){toast("무료특강 일시가 있는 강의가 필요합니다.",{tone:"info"});return;}
    setEdit({course_id:first.id,slug:"",draft:source?{...rebase(source.draft,first,true),title:source.draft.title+" 복사본"}:template(first)});
    setTab("콘텐츠 편집");setN(7);setSchedule("");setDirty(true);
  }
  async function open(id:string,next:string){
    setBusy(true);
    try{
      const c=await api<Campaign>("/"+id);
      if(next==="복제")newCampaign(c);
      else{
        savedCampaign.current={id:c.id,revision:c.revision};
        setEdit(c);setDirty(false);setN(7);setSchedule("");setTab(["참여자","분석","질문"].includes(next)?next:"콘텐츠 편집");
        if(["미리보기","게시","종료"].includes(next))setModal(next);
      }
    }catch(e){toast(message(e),{tone:"error"});}finally{setBusy(false);}
  }
  async function persist(action:string,draft:Draft){
    if(!edit||busy)throw Error("잠시 후 다시 시도해 주세요.");
    setBusy(true);
    try{
      // A second reading save may already be queued when the first POST returns.
      const current=savedCampaign.current??edit;
      const path=current.id?"/"+current.id+(action==="save"?"":"/"+action):"";
      const result=await api<Campaign>(path,current.id&&action==="save"?"PATCH":"POST",{
        course_id:edit.course_id,slug:edit.slug,draft,revision:current.revision,
        scheduled_at:action==="publish"&&schedule?new Date(schedule+"+09:00").toISOString():undefined});
      savedCampaign.current={id:result.id,revision:result.revision};
      setEdit(result);setDirty(false);setSchedule("");refresh(revision+1);
    }finally{setBusy(false);}
  }
  async function save(action:string){
    if(!edit||busy)return;
    try{
      await persist(action,edit.draft);
      toast(action==="save"?"초안을 저장했습니다.":action==="publish"?(schedule?"게시를 예약했습니다.":"게시했습니다."):action==="archive"?"캠페인을 종료했습니다.":"게시를 해제했습니다.");
      setModal("");
      if(action!=="save")setTab("게시 관리");
    }catch(e){toast(message(e),{tone:"error"});}
  }
  if(!edit||!course){
    const rows=sortByNearestWebinar(data.rows.filter(row=>!initialCourseId||row.course_id===initialCourseId).map(row=>({...row,free_webinar_at:data.courses.find(c=>c.id===row.course_id)?.free_webinar_at})));
    return <div className="space-y-5">
      <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-bold">예열 캠페인</h1>
        {canEdit&&<Button onClick={()=>newCampaign()} disabled={busy}><Plus/>새 캠페인</Button>}</div>
      <div className="overflow-auto rounded-xl border bg-card"><table className={table}><thead><tr>
        {["캠페인명","강사 / 강의","무료특강","상태","방문","로그인","HOT","참석 의향","출석","구매","수정일","운영"].map(h=><th key={h}>{h}</th>)}
      </tr></thead><tbody>{rows.map(row=>{
        const c=data.courses.find(x=>x.id===row.course_id),s=statusAt(row);
        return <tr key={row.id}><td><button className="font-semibold text-blue-700 hover:underline" disabled={busy} onClick={()=>open(row.id,"편집")}>{row.title}</button></td>
          <td className="max-w-56 truncate" title={c?label(c):""}>{c?label(c):"—"}</td><td>{c?.free_webinar_at?localTime(c.free_webinar_at).replace("T"," "):"—"}</td>
          <td className={s==="published"?"font-semibold text-emerald-700":""}>{states[s]}</td>
          {([row.metrics.visitors,row.metrics.identified,row.metrics.hot,row.metrics.intent,row.metrics.attended,row.metrics.paid]).map((v,i)=><td key={i} className="tabular-nums">{ko(v)}</td>)}
          <td>{localTime(row.updated_at).slice(0,10)}</td>
          <td>{["미리보기","참여자","질문","분석",...(canEdit?["복제",s==="published"||s==="scheduled"?"종료":"게시"]:[])].map(t=>
            <Button key={t} size="xs" variant="ghost" disabled={busy} onClick={()=>open(row.id,t)}>{t}</Button>)}</td></tr>;
      })}</tbody></table>
      {!rows.length&&<p className="p-12 text-center text-muted-foreground">등록된 캠페인이 없습니다.</p>}</div>
    </div>;
  }
  const d=edit.draft;
  const url=data.origin+"/challenge/"+edit.slug;
  const state=edit.status?statusAt({status:edit.status,scheduled_at:edit.scheduled_at||null}):"draft";
  const isOpen=state==="published"||state==="scheduled";
  const locked=!!edit.version||!canEdit;
  const preview={...d,cover:course.banner_image_path?courseBannerUrl(course.id,course.updated_at):"",signupLink:course.landing_page_link?.trim(),chatLink:course.free_kakao_room_1_short_link?.trim(),days:d.days.map(day=>({...day,readings:day.readings?.filter(readingReady)})),instructor:course.instructor_name||"",course:course.name,cohort:course.cohort||"",eventAt:course.free_webinar_at||d.days[0].unlock,slug:edit.slug,loginReady:true,version:0};
  const share=campaignShare(preview);
  const og=d.og??{title:"",description:"",image:""};
  return <div className="space-y-5 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <Button size="icon" variant="outline" aria-label="캠페인 목록" disabled={busy} onClick={()=>dirty?setModal("나가기"):list()}><ArrowLeft/></Button>
      <h1 className="mr-auto text-xl font-bold">{edit.id?d.title||"캠페인 편집":"새 캠페인"}</h1>
      {canEdit&&<WarmupAiLink key={edit.id+"-"+edit.course_id} id={edit.id} dirty={dirty} busy={busy} reload={()=>edit.id&&open(edit.id,"콘텐츠 편집")}/>}
      <Button variant="outline" onClick={()=>setModal("미리보기")}><Smartphone/>모바일 미리보기</Button>
      {edit.id&&<Button variant="outline" onClick={()=>setModal("단톡방 링크")}><Link2/>단톡방 링크</Button>}
      {canEdit&&<><Button disabled={busy||!dirty} variant="outline" onClick={()=>save("save")}><Save/>초안 저장</Button>
        {edit.id&&<Button disabled={busy||dirty} onClick={()=>setModal("게시")}>{isOpen?"다시 게시":"게시"}</Button>}</>}
    </div>
    {edit.id&&<nav className="flex flex-wrap gap-2 border-b pb-3">{["콘텐츠 편집","참여자","질문","분석","게시 관리"].map(item=>
      <Button key={item} disabled={busy} variant={tab===item?"secondary":"ghost"} onClick={()=>setTab(item)}>{item}</Button>)}</nav>}
    {tab==="콘텐츠 편집"?<UploadState.Provider value={setBusy}><fieldset disabled={!canEdit||busy} className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(300px,0.8fr)_minmax(420px,1.3fr)]">
      <section className={box+" min-w-0 space-y-4"}>
        <h2 className="text-lg font-semibold">캠페인 정보</h2>
        <MarkdownUpload draft={d} update={modify} instructor={course.instructor_name} eventAt={course.free_webinar_at}/>
        <label className="block">강의 / 기수<select className={input} disabled={locked} value={course.id} onChange={e=>{
          const c=courses.find(x=>x.id===e.target.value)!;
          const next=rebase(d,c);
          if(d.title===defaultTitle(course))next.title=defaultTitle(c);
          patch({course_id:c.id,draft:next});
        }}>{data.courses.filter(c=>courses.includes(c)||c.id===course.id).map(c=><option key={c.id} value={c.id}>{label(c)}</option>)}</select></label>
        <p className="text-muted-foreground">무료특강 {course.free_webinar_at?localTime(course.free_webinar_at).replace("T"," "):"일정 미정"}</p>
        <label className="block">캠페인명<input className={input} maxLength={150} value={d.title} onChange={e=>modify({title:e.target.value})}/></label>
        <label className="block">공개 주소<input className={input} disabled={locked} placeholder="choco-3" value={edit.slug} maxLength={64} onChange={e=>patch({slug:e.target.value.trim().toLowerCase()})}/></label>
        <p className="break-all text-xs text-muted-foreground">{url}</p>
        <label className="block">인트로 문구<textarea className={input} rows={3} maxLength={1500} value={d.intro} onChange={e=>modify({intro:e.target.value})}/></label>
        <label className="block">CTA 문구<input className={input} maxLength={70} value={d.cta} onChange={e=>modify({cta:e.target.value})}/></label>
        <details className="border-t pt-4">
          <summary className="cursor-pointer font-semibold">공유 미리보기 (OG 설정)</summary>
          <div className="mt-4 grid gap-3">
            <div>미리보기 이미지<Picture course={course.id} url={og.image} update={image=>modify({og:{...og,image}})}/></div>
            {og.image&&!safeUrl(og.image)&&<p role="alert" className="text-xs text-red-600">이미지 주소는 HTTPS로 입력해 주세요.</p>}
            <label>공유 제목<input className={input} maxLength={150} placeholder={d.title} value={og.title} onChange={e=>modify({og:{...og,title:e.target.value}})}/></label>
            <label>공유 설명<textarea className={input} rows={3} maxLength={300} placeholder={d.subtitle||d.intro} value={og.description} onChange={e=>modify({og:{...og,description:e.target.value}})}/></label>
            <p className="text-xs text-muted-foreground">빈 항목에는 강의 대표이미지, 캠페인명, 부제 또는 인트로 문구가 적용됩니다.</p>
            <div className="min-w-0 overflow-hidden rounded-xl border bg-background">
              {share.image&&(!og.image||safeUrl(og.image))&&<img src={share.image} alt="공유 미리보기" className="aspect-[1.91] w-full object-cover"/>}
              <div className="space-y-1 p-3">
                <strong className="line-clamp-2 break-all">{share.title}</strong>
                <p className="line-clamp-2 break-all text-muted-foreground">{share.description}</p>
                <span className="text-xs text-muted-foreground">bizupclass.net</span>
              </div>
            </div>
          </div>
        </details>
        {!data.ready&&<p className="break-keep text-amber-800">카카오 키 설정 전에는 익명 참여와 참석 예약만 가능합니다.</p>}
        {isOpen&&<p className="text-muted-foreground">초안을 저장한 후 다시 게시하면 고객 화면에 반영됩니다.</p>}
      </section>
      <Editor key={n} draft={d} n={n} select={setN} course={course.id} update={modify}>
        <ReadingEditor day={d.days.find(day=>day.n===n)!} course={course.id} slug={edit.slug} origin={data.origin}
          save={readings=>persist("save",{...d,days:d.days.map(day=>day.n===n?{...day,readings}:day)})}/>
      </Editor>
    </fieldset></UploadState.Provider>:tab==="게시 관리"?<section className={box+" space-y-4"}>
      <h2 className="text-lg font-semibold">게시 관리</h2>
      <p>{states[state]} · 버전 {ko(edit.version||0)} {edit.published_at&&" · "+localTime(edit.published_at).replace("T"," ")}</p>
      <div className="flex flex-wrap items-center gap-2"><span className="break-all">{url}</span>
        <Button variant="outline" onClick={()=>copy(url)}><Copy/>링크 복사</Button>
        {state==="published"&&<Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink/>페이지 열기</a></Button>}</div>
      {canEdit&&isOpen&&<div className="flex gap-2"><Button variant="outline" disabled={dirty} onClick={()=>setModal("게시 해제")}>게시 해제</Button><Button disabled={dirty} variant="destructive" onClick={()=>setModal("종료")}>캠페인 종료</Button></div>}
      <ChatNotice title={(isOpen&&edit.published?.title)||d.title} url={url} state={state}/>
    </section>:edit.id&&<Results published={edit.published} id={edit.id} title={d.title} tab={tab} permissions={data.permissions}/>}
    <Dialog open={!!modal} onOpenChange={value=>{if(!value&&!busy)setModal("");}}>
      <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogTitle>{modal}</DialogTitle>
        {modal==="미리보기"?<>
          <div className="flex flex-wrap gap-1">{[0,...numbers].map(i=><Button key={i} size="xs" variant={previewDay===i?"default":"outline"} onClick={()=>setPreviewDay(i)}>{i?"D-"+i:"홈"}</Button>)}</div>
          <div className="mx-auto w-full max-w-[390px] overflow-hidden rounded-2xl border"><Challenge key={previewDay} campaign={preview} initialDay={previewDay||undefined} preview
            onPreviewReading={id=>setPreviewReading(d.days.flatMap(day=>day.readings??[]).find(r=>r.id===id))}/></div>
          {previewReading&&<Dialog open onOpenChange={open=>{if(!open)setPreviewReading(undefined);}}>
            <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-[390px]">
              <DialogTitle className="sr-only">글 미리보기</DialogTitle>
              <ReadingArticle reading={previewReading}/>
              <Button variant="outline" onClick={()=>setPreviewReading(undefined)}>미션으로 돌아가기</Button>
            </DialogContent>
          </Dialog>}
        </>:modal==="단톡방 링크"?numbers.map(i=><div key={i} className="flex items-center gap-2"><strong className="shrink-0">D-{i}</strong>
          <input readOnly className={input} aria-label={"D-"+i+" 링크"} value={url+"?src=kakao_d"+i} onFocus={e=>e.target.select()}/>
          <Button variant="outline" onClick={()=>copy(url+"?src=kakao_d"+i)}><Copy/>복사</Button>
          {d.days.find(day=>day.n===i)?.chat&&<Button variant="outline" onClick={()=>copy(d.days.find(day=>day.n===i)!.chat!.replaceAll("[챌린지 링크]",url+"/day/"+i+"?src=kakao_d"+i),"발송 문구")}>문구 복사</Button>}
        </div>):modal==="나가기"?<>
          <p>저장하지 않은 변경 사항을 버리고 목록으로 이동할까요?</p><Button onClick={list}>목록으로 이동</Button></>:modal==="게시"?<>
          <p className="break-all">{url}</p>{state!=="published"&&<label>예약 게시 시각 (한국시간, 비워두면 즉시 게시)<input className={input} type="datetime-local" value={schedule} onChange={e=>setSchedule(e.target.value)}/></label>}
          <Button disabled={busy} onClick={()=>save("publish")}>{schedule?"예약 게시":"지금 게시"}</Button>
        </>:<><p>고객 페이지를 비공개로 전환합니다. 참여 기록은 유지됩니다.</p><Button disabled={busy} onClick={()=>save(modal==="종료"?"archive":"unpublish")}>{modal}</Button></>}
      </DialogContent>
    </Dialog>
  </div>;
}
