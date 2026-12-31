"use client";
import {useRef,useState} from "react";
import {Upload} from "lucide-react";
import {Button} from "@/components/ui/button";
import {toast} from "@/components/ui/toast";
import {ko,localTime,responses,type Draft} from "@/lib/warmup/model";
import {message} from "./client";
import type {importMarkdown} from "@/lib/warmup/markdown-import";

export function MarkdownUpload({draft,update,agent=false,instructor,eventAt}:{draft:Draft;update:(d:Draft)=>void;agent?:boolean;instructor?:string|null;eventAt?:string|null}){
  const file=useRef<HTMLInputElement>(null);
  const [pending,setPending]=useState<{source:Draft;result:ReturnType<typeof importMarkdown>}>();
  const [busy,setBusy]=useState(false);
  const result=pending?.source===draft?pending.result:undefined;
  async function read(f:File){
    setPending(undefined);setBusy(true);
    try{
      if(!/\.md$/i.test(f.name)||f.size>1000000)throw Error("1MB 이하의 .md 파일을 선택해 주세요.");
      const {importMarkdown}=await import("@/lib/warmup/markdown-import");
      setPending({source:draft,result:importMarkdown(await f.text(),draft,agent)});
    }catch(e){toast(message(e).slice(0,240),{tone:"error"});}finally{setBusy(false);}
  }
  return <div className="min-w-0 space-y-3 text-sm">
    <input ref={file} aria-label="챌린지 MD 파일" hidden type="file" accept=".md" onChange={e=>{
      const f=e.target.files?.[0];e.target.value="";if(f)void read(f);
    }}/>
    <Button variant="outline" disabled={busy} onClick={()=>file.current?.click()}><Upload/>{busy?"분석 중…":"7일 콘텐츠 MD 업로드"}</Button>
    {result&&<div className="space-y-3 rounded-xl border bg-muted/20 p-3">
      <strong>{result.instructor} · {ko(result.count)}문항</strong>
      <p>무료특강 {localTime(result.webinar).replace("T"," ")}</p>
      {((instructor&&instructor!==result.instructor)||(eventAt&&Date.parse(eventAt)!==Date.parse(result.webinar)))&&
        <p className="font-medium text-amber-800">파일과 강사 또는 웨비나 일정이 다릅니다. 현재 강의의 공개 일정은 유지됩니다. 본문 날짜를 확인해 주세요.</p>}
      {result.draft.days.map(d=><details key={d.n}>
        <summary className="cursor-pointer">D-{d.n} · {d.title} ({ko(d.blocks.filter(b=>responses.includes(b.type)).length)}문항)</summary>
        <div className="space-y-2 whitespace-pre-line border-l pl-3">{d.blocks.filter(b=>b.text).map(b=><p key={b.id}>{b.text} {b.options.join(" / ")}</p>)}
          <p>{d.responseTitle} {d.responseMessage}</p><p>{d.completionTitle} {d.completion}</p>
          {d.readings?.map(r=><p key={r.id}>읽을거리 · {r.title}</p>)}
        </div>
      </details>)}
      <p>인트로와 7일치 본문, 문항, 완료 문구를 교체합니다. 같은 제목의 일반 텍스트 읽을거리는 갱신하며 기존 서식 문서는 유지합니다.</p>
      <div className="flex flex-wrap gap-2"><Button onClick={()=>{update(result.draft);setPending(undefined);toast("7일치를 적용했습니다. 초안을 저장해 주세요.",{tone:"info"});}}>7일치 적용</Button>
        <Button variant="outline" onClick={()=>setPending(undefined)}>취소</Button></div>
    </div>}
  </div>;
}
