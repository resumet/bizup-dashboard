import type {Participant} from "./report";
import {localTime,numbers} from "./model";

export function funnel(people:Participant[],days?:{n:number;unlock:string}[],now=Date.now()){
  let cohort=people;
  return numbers.map(n=>{
    const from=cohort.length;
    cohort=cohort.filter(p=>p.opened.includes(n));
    const locked=days?.some(d=>d.n===n&&Date.parse(d.unlock)>now)??false;
    return {n,from,locked,through:cohort.length,opened:people.filter(p=>p.opened.includes(n)).length,
      done:people.filter(p=>p.done.includes(n)).length,drop:!locked&&from?(from-cohort.length)/from:0};
  });
}
export const exportHeaders=["캠페인","visitor_id","user_id","이름","전화번호",...numbers.map(n=>"D-"+n),"완료 일수","경험 수준","주요 고민","고객 유형","어려운 단계","장애물","질문","점수","온도","로그인","참석 의향","실제 출석","구매","구매 금액","첫 방문","마지막 방문","최초 유입","최근 유입"];
export function exportLine(title:string,p:Participant){
  const mark=(v:unknown)=>v?"O":"X";
  return [title,p.id,p.user,p.name,p.phone,...numbers.map(n=>mark(p.done.includes(n))),p.done.length,
    ...["experience_level","primary_pain_point","customer_type","difficult_stage","objection"].map(k=>p.fields[k]?.join(", ")??""),
    p.messages.join("\n"),p.score,p.temperature,mark(p.user),mark(p.intent),mark(p.attended),mark(p.amount),p.amount,localTime(p.first),localTime(p.last),p.source,p.lastSource];
}
