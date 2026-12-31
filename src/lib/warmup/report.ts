import {applicantPhoneKey,applicantEmailKey,type coursePayerContacts} from "@/lib/free-students/unpaid";
import {engagement,progressOf,type EventRow,type Visitor} from "./participation";
import {localTime} from "./model";

export type Checkin={kakao_id:string|null;phone:string;attended_at:string};
type Payments=ReturnType<typeof coursePayerContacts>;
export type Participant=ReturnType<typeof analyze>["people"][number];
export type Report=ReturnType<typeof analyze>;
export type Metrics={visitors:number;identified:number;hot:number;intent:number;attended:number;paid:number};

export function analyze(visitors:Visitor[],events:EventRow[],attendance:Checkin[],payments:Payments,today=localTime(new Date().toISOString()).slice(0,10)){
  const groups=new Map<string,Visitor[]>(),owners=new Map<string,string|null>(),eventMap=new Map<string,EventRow[]>();
  const keys=new Map<string,string>();
  for(const visitor of visitors){
    const key=visitor.kakao_id||visitor.id;
    keys.set(visitor.id,key);
    const group=groups.get(key)??[]; group.push(visitor); groups.set(key,group);
    if(!visitor.kakao_id)continue;
    for(const contact of [applicantPhoneKey(visitor.phone),applicantEmailKey(visitor.email)].filter(Boolean)){
      if(!owners.has(contact))owners.set(contact,key);
      else if(owners.get(contact)!==key)owners.set(contact,null);
    }
  }
  const links=new Map<string,Set<string>>();
  for(const e of events){
    const key=keys.get(e.visitor_id);
    if(!key)continue;
    const list=eventMap.get(key)??[];list.push(e);eventMap.set(key,list);
    if(e.event_name==="campaign_enter"&&e.metadata.source){
      const group=links.get(e.metadata.source)??new Set<string>();
      group.add(key);links.set(e.metadata.source,group);
    }
  }
  // Project conversions from the current course ledgers so refunds and attendance corrections are reflected.
  const present=new Map<string,string>(),orders=new Map<string,{event_name:"purchase";day:string;amount:number}[]>();
  for(const row of attendance){
    const owner=row.kakao_id||owners.get(applicantPhoneKey(row.phone));
    if(owner&&(!present.has(owner)||present.get(owner)!>row.attended_at))present.set(owner,row.attended_at);
  }
  for(const pay of payments){
    if(pay.revenue<=0)continue;
    const ids=new Set([...pay.phones,...pay.emails].map(k=>owners.get(k)).filter((id):id is string=>!!id));
    if(ids.size!==1)continue;
    const id=Array.from(ids)[0],items=orders.get(id)??[];
    items.push({event_name:"purchase",day:pay.day,amount:pay.revenue});orders.set(id,items);
  }
  const questions:{visitor:string;id:string;person:string;day:number;text:string;date:string;status:string}[]=[];
  const people=Array.from(groups.entries(),([key,group])=>{
    const first=group.reduce((a,b)=>a.first_seen_at<b.first_seen_at?a:b);
    const last=group.reduce((a,b)=>a.last_seen_at>b.last_seen_at?a:b);
    const name=last.name||"익명 #"+first.id.slice(0,6).toUpperCase();
    const history=eventMap.get(key)??[];
    if(group.length>1)history.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
    const progress=progressOf(history,!!last.kakao_id);
    const fields:Record<string,string[]>={};
    const opened=new Set<number>();
    const messages:string[]=[];
    for(const e of history){
      if(e.event_name==="day_open"&&e.day_number)opened.add(e.day_number);
      if(e.metadata.field==="comparison"&&e.metadata.values&&e.block_id){
        fields["product_"+e.block_id]=[e.metadata.values[0]];
        fields["reason_"+e.block_id]=[e.metadata.values[1]];
      }else if(e.metadata.field&&e.metadata.values)fields[e.metadata.field]=e.metadata.values;
      if(e.event_name==="question_submit"){
        const text=e.metadata.values?.[0]??"";messages.push(text);
        questions.push({visitor:e.visitor_id,id:e.id,person:name,day:e.day_number!,text,date:e.created_at,status:e.question_status});
      }
    }
    const attended=present.get(key)||"", purchases=orders.get(key)??[];
    const amount=purchases.reduce((sum,pay)=>sum+pay.amount,0);
    const conversions=[...(attended?[{event_name:"live_attendance" as const, day:localTime(attended).replace("T"," ")}]:[]),...purchases];
    return {id:first.id,user:last.kakao_id||"",name,phone:last.phone||"",first:first.first_seen_at,last:last.last_seen_at,
      source:first.first_source,lastSource:last.last_source,done:progress.done,opened:[...opened],intent:progress.intent,fields,
      messages,conversions,attended,amount,today:history.some(e=>e.day_number&&localTime(e.created_at).slice(0,10)===today),
      ...engagement(history,progress.loggedIn,!!attended,amount>0)};
  }).sort((a,b)=>b.score-a.score||b.last.localeCompare(a.last));
  const metrics:Metrics={visitors:people.length,identified:people.filter(p=>p.user).length,hot:people.filter(p=>p.temperature==="HOT").length,
    intent:people.filter(p=>p.intent).length,attended:people.filter(p=>p.attended).length,paid:people.filter(p=>p.amount>0).length};
  return {metrics,people,questions:questions.sort((a,b)=>b.date.localeCompare(a.date)),links:Array.from(links,([source,set])=>({source,count:set.size}))};
}
