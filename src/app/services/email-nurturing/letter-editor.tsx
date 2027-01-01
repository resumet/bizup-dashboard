"use client";
import {useRef,useState} from "react";
import {createPortal} from "react-dom";
import {DocumentEditor,type Controls} from "@/features/document-editor-v2/editor";
import {DocumentRenderer} from "@/components/course-documents/document-renderer";
import {toast} from "@/components/ui/toast";
import {type SavedLetter,readingUrl} from "@/lib/email-nurturing/full-letter";
import {contrast} from "@/lib/email-nurturing/letter-colors";
import type {Act} from "./manager";

export default function LetterEditor({initial,signup,buttonColor,act,close,insert}:{initial:SavedLetter[];buttonColor:string;signup:string;act:Act;close:()=>void;insert:(url:string)=>boolean}) {
 const [list,setList]=useState(initial);
 const [key,setKey]=useState(initial[0]?.id || "");
 const current=list.find(row=>row.id===key);
 const [fields,setFields]=useState(current?.draft ?? {signup,label:"무료 라이브 신청하기 →",color:buttonColor,title:"",content:[]});
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false);
 const controls=useRef<Controls>(null);
 const url=current?.live?readingUrl(window.location.origin,current.id):"";
 function change(patch:Partial<typeof fields>){
   setFields({...fields,...patch});
   controls.current?.changed();
 }
 function select(next:string){
   if(busy || (dirty && !confirm("저장하지 않은 변경을 버릴까요?"))) return;
   const chosen=list.find(row=>row.id===next);
   setFields(chosen?.draft ?? {signup,label:"무료 라이브 신청하기 →",color:buttonColor,title:"",content:[]});
   setDirty(false);
   setKey(next);
 }
 async function publish(live:boolean){
   if(!current || dirty || busy || !confirm(live?"저장한 레터를 링크가 있는 누구나 볼 수 있게 공개할까요?":"기존 링크에서도 볼 수 없도록 공개를 중지할까요?"))return;
   setBusy(true);
   try{
     const saved=await act({action:"publish-letter",id:key,version:current.updated_at,live});
     if(saved){
       setList(list.map(row=>row.id===key?{...row,live,updated_at:saved.updated_at}:row));
       toast(live?"레터를 공개했습니다.":"공개를 중지했습니다.");
     }
   } finally {setBusy(false);}
 }
 return createPortal(<div role="dialog" aria-modal="true" aria-label="레터 전체 읽기" className="email-letter fixed inset-0 z-[100] bg-background p-3 text-sm">
   <div className="mx-auto flex h-full max-w-6xl flex-col gap-2">
     <div className="flex flex-wrap items-center gap-2 [&_button]:rounded-lg [&_button]:border [&_button]:px-3 [&_button]:py-2 [&_button:disabled]:opacity-40">
       <b>레터 전체 읽기</b>
       <select aria-label="저장된 전체 레터" className="min-w-0 max-w-xs rounded-lg border p-2" value={key} onChange={e=>select(e.target.value)}>
         <option value="">새 레터 작성</option>
         {list.map(row=><option key={row.id} value={row.id}>{row.live?"[공개] ":"[초안] "}{row.draft.title}</option>)}
       </select>
       <button disabled={!current||dirty||busy} onClick={()=>publish(true)}>{url?"공개본 갱신":"공개하기"}</button>
       {url && <><button disabled={busy||dirty} onClick={()=>publish(false)}>공개 중지</button>
         <a href={url} target="_blank" rel="noreferrer">공개본 보기 ↗</a>
         <button disabled={busy||dirty} className="bg-primary text-primary-foreground" onClick={()=>{if(insert(url))close();}}>메일에 전체 읽기 버튼 넣기</button></>}
       <button className="ml-auto" disabled={busy} onClick={()=>{if(!dirty||confirm("저장하지 않은 변경을 버리고 닫을까요?")) close();}}>닫기</button>
     </div>
     <div className="flex flex-wrap items-center gap-2 [&_input]:rounded-md [&_input]:border [&_input]:p-2">
       <label className="flex min-w-0 flex-1 items-center gap-2">신청 주소<input type="url" className="min-w-32 flex-1" value={fields.signup} placeholder="https://www.bizupclass.com/free-courses/…" onChange={e=>change({signup:e.target.value})}/></label>
       <label>버튼 문구 <input maxLength={100} value={fields.label} onChange={e=>change({label:e.target.value})}/></label>
       <label>색상 <input type="color" className="h-10 align-middle" value={fields.color} onChange={e=>change({color:e.target.value})}/></label>
     </div>
     <DocumentEditor documentKey={key || "new"} mode="letter" controls={controls} title={fields.title} initial={fields.content} caption="전체 레터" onDirty={setDirty} onBusy={setBusy}
       upload={async file=>{const data=new FormData();data.append("image",file);const result=await act(data);if(!result?.url)throw Error("이미지 등록 실패");return result.url;}}
       write={async ({title,content})=>{
         const draft={...fields,title,content};
         const saved=await act({action:"save-letter",id:current?.id,version:current?.updated_at,draft});
         if(!saved)throw Error("신청 주소와 내용을 확인하세요.");
         setFields(draft);
         setList([{id:saved.id,updated_at:saved.updated_at,draft,live:!!current?.live},...list.filter(row=>row.id!==key)]);
         if(!key){setDirty(false);setBusy(false);setKey(saved.id);}
       }}
       preview={blocks=><><DocumentRenderer blocks={blocks} editorPreview/><div className="my-5 rounded-xl p-4 text-center font-bold" style={{backgroundColor:fields.color,color:contrast(fields.color)}}>{fields.label}</div></>}
     />
   </div>
 </div>,document.body);
}
