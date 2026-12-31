import { block, ko, responses, type Block, type Draft } from "./model";

export const questionExample = `페이지 미션 · 문항별 하나씩 선택
1. 현재 어떤 상황이신가요?
   - 직장에 다니며 부업을 찾고 있어요.
   - 육아나 가사와 병행할 일을 찾고 있어요.
   - 퇴직 이후의 수입을 준비하고 있어요.
   - 현재 사업 외에 새로운 수입원이 필요해요.
   - 온라인 판매를 하고 있지만 매출이 고민이에요.
2. 부업으로 이루고 싶은 첫 월 순수익 목표는 얼마인가요?
   - 30만원 / 50만원 / 100만원 / 300만원 / 500만원 이상
3. 지금 가장 걱정되는 부분은 무엇인가요?
   - 초기 자본이 부족해요.
   - 시간이 부족해요.
   - 컴퓨터를 잘 못해요.
   - 어떤 상품을 팔아야 할지 모르겠어요.
   - 배워도 수익이 나지 않을까 봐 걱정돼요.`;

type Question = Pick<Block,"text"|"options"|"answer"|"explanation"> & {type:"single"|"multi"|"question"|"quiz"};
type Group = {n:number; title?:string; questions:Question[]};
export function parseQuestions(source:string, selected:number):Group[] {
  const groups:Group[]=[];
  let group:Group={n:selected,questions:[]};
  let mode:Question["type"]="single";
  let current:Question|undefined;
  for(const [i,raw] of source.split(/\r?\n/).entries()){
    const line=raw.trim().replace(/^#+\s+/,"");
    if(!line)continue;
    const error=(message:string)=>new Error(ko(i+1)+"행 · "+message);
    const date=line.match(/^D-([1-7])(?:[\s:·]+(.*))?$/i);
    if(date){
      if(groups.some(g=>g.n===Number(date[1])))throw error("같은 날짜가 두 번 나옵니다.");
      group={n:Number(date[1]),title:date[2]?.trim(),questions:[]};
      groups.push(group);
      mode="single";
      current=undefined;
      continue;
    }
    if(!groups.length)groups.push(group);
    const title=line.match(/^미션 제목\s*[:：]\s*(.+)$/);
    if(title){group.title=title[1];continue;}
    if(/^페이지 미션/.test(line)){
      if(/복수|여러|다중/.test(line))mode="multi";
      else if(/하나|단일|1개|한 개/.test(line)||line==="페이지 미션")mode="single";
      else if(/주관식|자유 질문/.test(line))mode="question";
      else if(/O\/?X/i.test(line))mode="quiz";
      else throw error("문항 유형을 단일 선택, 복수 선택, 주관식 또는 O/X로 적어 주세요.");
      current=undefined;
      continue;
    }
    const q=line.match(/^(\d+)[.)]\s*(.*)$/);
    if(q){
      if(Number(q[1])!==group.questions.length+1)throw error("문항 번호를 1번부터 순서대로 입력해 주세요.");
      const text=q[2].trim();
      if(!text||text.length>4000)throw error("질문을 1~4,000자로 입력해 주세요.");
      current={type:mode,text,options:mode==="quiz"?["O","X"]:[]};
      group.questions.push(current);
      continue;
    }
    if(!current)throw error("질문 앞에 1. 또는 2.처럼 번호를 붙여 주세요.");
    if(current.type==="quiz"){
      const answer=line.match(/^정답\s*[:：]\s*([OX])$/i);
      const note=line.match(/^해설\s*[:：]\s*(.+)$/);
      if(answer){current.answer=answer[1].toUpperCase() as "O"|"X";continue;}
      if(note&&note[1].length<=1000){current.explanation=note[1];continue;}
      throw error("정답: O 또는 정답: X와 1,000자 이내의 해설을 입력해 주세요.");
    }
    if(current.type==="question")throw error("주관식에는 선택지를 추가할 수 없습니다.");
    const option=line.match(/^[-*•·]\s*(.*)$/);
    if(!option&&!line.includes(" / "))throw error("선택지 앞에 - 기호를 붙여 주세요.");
    for(const value of (option?.[1]??line).split(/\s+\/\s+/).map(v=>v.trim())){
      if(!value||value.length>160||current.options.includes(value))throw error("선택지를 중복 없이 1~160자로 입력해 주세요.");
      current.options.push(value);
    }
  }
  if(!groups.length)throw Error("미션과 문항을 입력해 주세요.");
  for(const g of groups){
    if(!g.questions.length)throw Error("D-"+g.n+" 문항이 없습니다.");
    if((g.title?.length??0)>100)throw Error("미션 제목은 100자까지 입력할 수 있습니다.");
    for(const [index,q] of g.questions.entries()){
      const prefix="D-"+g.n+" "+ko(index+1)+"번 · ";
      if(q.type==="quiz"&&!q.answer)throw Error(prefix+"정답을 입력해 주세요.");
      if(q.type!=="question"&&(q.options.length<2||q.options.length>20))throw Error(prefix+"선택지를 2~20개 입력해 주세요.");
    }
  }
  return groups;
}

export function importQuestions(draft:Draft, groups:Group[], replace:boolean):Draft{
  return {...draft,days:draft.days.map(day=>{
    const group=groups.find(g=>g.n===day.n);
    if(!group)return day;
    const blocks=day.blocks.filter(b=>!replace||!responses.includes(b.type));
    const questions=group.questions.map(q=>{
      const field=q.type==="quiz"?"quiz_answer":q.type==="question"?"question":"";
      return {...block(q.type,q.text,q.options,field),...q,required:true};
    });
    if(blocks.length+questions.length>40)throw Error("D-"+day.n+"의 블록은 최대 40개입니다.");
    const index=blocks.findIndex(b=>["login","intent","mission"].includes(b.type));
    blocks.splice(index<0?blocks.length:index,0,...questions);
    return {...day,title:group.title||day.title,blocks};
  })};
}
