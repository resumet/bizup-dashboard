import {z} from "zod";
import { canComplete, type Block, type Day, type Progress, type Snapshot } from "./model";

export type Visitor = {id:string;kakao_id:string|null;name:string|null;phone:string|null;email:string|null;
  first_source:string;last_source:string;first_seen_at:string;last_seen_at:string};
export type EventRow = {id:string;visitor_id:string;event_name:string;day_number:number|null;block_id:string|null;
  created_at:string;question_status:string;metadata:{values?:string[];field?:string;source?:string;correct?:boolean;progress?:number;message_day?:number}};
export const videoEvents=["video_start","video_25","video_50","video_70","video_90","video_complete"] as const;
export const inputSchema=z.object({
  id:z.uuid(),version:z.number().int().positive(),day:z.number().int().min(1).max(7).optional(),block:z.uuid().optional(),
  name:z.enum(["campaign_enter","page_view","day_open","content_view","response","mission_complete","attendance_intent","login_click",...videoEvents]),
  values:z.array(z.string().trim().min(1).max(1000)).max(20).optional(),source:z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).optional(),
});
export type Action=z.infer<typeof inputSchema>;
export type Write = {name:string;id:string;day?:number;block?:string;source?:string;meta?:EventRow["metadata"]};

export function progressOf(events:EventRow[],loggedIn:boolean):Progress {
  const done=new Set<number>(),videos=new Set<string>(),answers:Record<string,string[]>={};
  let intent=false;
  for(const e of events) {
    if(e.event_name==="mission_complete"&&e.day_number)done.add(e.day_number);
    if(e.event_name==="video_progress"&&e.metadata.progress===70&&e.block_id)videos.add(e.block_id);
    if(e.event_name==="attendance_intent")intent=true;
    if(e.block_id&&e.metadata.values)answers[e.block_id]=e.metadata.values;
  }
  return {done:[...done],answers,videos:[...videos],intent,loggedIn};
}
function response(block:Block,values:string[]):Pick<Write,"name"|"meta">|null {
  if(block.type==="comparison"){
    if(values.length!==2||!block.options.includes(values[0])||!block.comparison?.reasons.includes(values[1]))return null;
    return {name:"survey_submit",meta:{values,field:"comparison"}};
  }
  if(!values.length||new Set(values).size!==values.length||(block.type!=="multi"&&values.length!==1))return null;
  const meta={values,field:block.field};
  if(block.type==="question"&&values[0].length>(block.maxLength??1000))return null;
  if(block.type==="multi"&&(values.length<(block.minSelections??1)||values.length>(block.maxSelections??20)))return null;
  if(block.type==="question"&&["product_candidate","product_problem"].includes(block.field))return {name:"survey_submit",meta};
  if(block.type==="question")return {name:"question_submit",meta};
  if(values.some(v=>!block.options.includes(v)))return null;
  if(block.type==="objective")return {name:"quiz_submit",meta:{...meta,correct:values[0]===block.options[block.correctIndex!]}};
  if(block.type==="quiz")return {name:"quiz_submit",meta:{...meta,correct:values[0]===block.answer}};
  if(block.type==="vote")return {name:"vote_submit",meta};
  if(block.type==="single"||block.type==="multi")return {name:"survey_submit",meta};
  return null;
}
export function validateAction(snapshot:Snapshot,input:Action,progress:Progress,now=Date.now()):Write|null {
  const {id,day,block,name}=input;
  const content:Day|undefined=snapshot.days.find(d=>d.n===day);
  if(day&&(!content||Date.parse(content.unlock)>now))return null;
  if(name==="campaign_enter"||name==="page_view"){
    const source=input.source||"direct";
    const message_day=Number(/^kakao_d([1-7])$/.exec(source)?.[1])||undefined;
    return {id,name,day,source,meta:{source,message_day}};
  }
  if(!content)return null;
  if(name==="day_open")return {id,name,day};
  const b=content.blocks.find(item=>item.id===block);
  if(!b)return null;
  const base={id,day,block,name};
  if(name==="content_view")return base;
  if(name==="login_click"&&b.type==="login")return base;
  if(name==="mission_complete"&&b.type==="mission"&&canComplete(content,progress))return base;
  if(name==="attendance_intent"&&b.type==="intent"&&day===1)return base;
  if(name==="response"){
    const answer=response(b,input.values??[]);
    return answer?{...base,...answer}:null;
  }
  if(b.type==="video"&&name.startsWith("video_"))return {...base,name:name==="video_start"||name==="video_complete"?name:"video_progress",meta:{progress:name==="video_start"?0:name==="video_complete"?100:Number(name.slice(6))}};
  return null;
}

export function engagement(events:EventRow[],loggedIn:boolean,attended:boolean,paid:boolean) {
  const awards=new Map<string,number>();
  for(const e of events){
    const day=e.day_number;
    switch(e.event_name){
      case "campaign_enter":awards.set("enter",1);break;
      case "day_open":case "content_view":awards.set("day"+day,1);break;
      case "video_progress":if(e.metadata.progress===70)awards.set("video"+day,2);break;
      case "mission_complete":awards.set("mission"+day,3);break;
      case "survey_submit":case "quiz_submit":case "vote_submit":case "question_submit":
        awards.set(e.event_name+e.block_id,e.event_name==="survey_submit"?3:e.event_name==="question_submit"?5:2);break;
      case "attendance_intent":awards.set("intent",5);
    }
  }
  const score=[...awards.values()].reduce((s,n)=>s+n,0)+(loggedIn?5:0)+(attended?10:0)+(paid?20:0);
  return {score,temperature:score>=20?"HOT":score>=8?"WARM":"COLD"};
}
