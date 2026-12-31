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
type Group = {n:number; title?:string; questions:Question[]; chat?:string; completion?:string; reading?:string; mission?:string; steps?:string; quick?:Question; practice?:boolean};
function parseNumbered(source:string, selected:number):Group[] {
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

function parseDay(raw:string,selected:number):Group{
  const date=raw.match(/^D-([1-7])(?:[ ·:|]+(.*))?(?:\n|$)/i);
  const n=date?Number(date[1]):selected;
  const title=date?.[2]?.split(/[|｜]/).at(-1)?.trim();
  const body=raw.slice(date?.[0].length??0).trim();
  const parts=body.split(/(?=^(?:단톡방 발송 문구|페이지 미션|간편 미션|완료(?:\s*\d+\s*\/\s*7| 문구)|추천 읽을거리))/m);
  if(!parts.some(p=>/^(단톡방 발송 문구|간편 미션|완료|추천 읽을거리)/.test(p))&&!date?.[2]?.includes("|")&&!/^페이지 미션.*\n1[.)].+ \/ /m.test(body))
    return parseNumbered(raw,selected)[0];
  const section=(name:string)=>parts.find(p=>p.startsWith(name))?.slice(name.length).replace(/^[\s·:：]+/,"").trim();
  const chat=section("단톡방 발송 문구"),reading=section("추천 읽을거리");
  const completion=section("완료")?.replace(/^(?:\d+\s*\/\s*7|문구)[\s·:：]*/,"");
  const page=section("페이지 미션");
  if(!page)throw Error("D-"+n+" · 페이지 미션을 입력해 주세요.");
  if((chat?.length??0)>10000||(completion?.length??0)>4000||(title?.length??0)>100||(reading?.length??0)>200)
    throw Error("제목 100자, 발송 문구 10,000자, 완료 문구 4,000자, 읽을거리 제목 200자 이내로 입력해 주세요.");
  const g:Group={n,title,chat,completion,reading,questions:[]};
  const quick=section("간편 미션");
  if(quick){
    const [text,...options]=quick.split(/[①-⑳]/).map(v=>v.trim());
    if(!text||options.length<2||options.some(v=>!v||v.length>160)||new Set(options).size!==options.length)
      throw Error("간편 미션의 질문과 ① ② 형식 선택지를 확인해 주세요.");
    g.quick={text,options,type:"single"};
  }
  const [heading,...lines]=page.split("\n");
  const numbered=/^1[.)]/.test(heading);
  const content=numbered?page:lines.join("\n").trim();
  if(!numbered&&!/하나씩 선택|단일 선택|복수 선택|주관식|O\/?X/i.test(heading))g.mission=heading;
  if(!g.mission&&!/^1[.)].+ \/ /.test(content)){
    g.questions=parseNumbered(numbered?page:"페이지 미션 · "+page,n)[0].questions;
    return g;
  }
  const steps:string[]=[];
  for(const line of content.split("\n")){
    const match=line.match(/^\d+[.)]\s*(.+?[.?？!])\s+(.+ \/ .+)$/);
    if(!match){steps.push(line);continue;}
    const q=parseNumbered("1. "+match[1]+"\n- "+match[2],n)[0].questions[0];
    g.questions.push(q);
  }
  g.steps=steps.join("\n").trim();
  g.practice=/상품 후보/.test(g.steps)&&/불편/.test(g.steps)&&/적고|적어|작성/.test(g.steps);
  if(!g.steps&&!g.questions.length)throw Error("페이지 미션 내용을 입력해 주세요.");
  if(g.steps.length>4000)throw Error("실습 안내는 4,000자까지 입력해 주세요.");
  return g;
}

export function parseQuestions(source:string,selected:number):Group[]{
  const clean=source.replace(/\r\n?/g,"\n").split("\n").map(v=>v.trim().replace(/^#+\s+|^>\s?/,"").replaceAll("**","")).filter(v=>!v.startsWith("~~~")&&!v.startsWith(String.fromCharCode(96).repeat(3))).join("\n").trim();
  if(!clean)throw Error("미션과 문항을 입력해 주세요.");
  const groups=clean.split(/(?=^D-[1-7](?:\s|$))/im).map(raw=>parseDay(raw.trim(),selected));
  if(new Set(groups.map(g=>g.n)).size!==groups.length)throw Error("같은 날짜가 두 번 나옵니다.");
  return groups;
}

export function importQuestions(draft:Draft, groups:Group[], replace:boolean):Draft{
  return {...draft,days:draft.days.map(day=>{
    const group=groups.find(g=>g.n===day.n);
    if(!group)return day;
    const blocks=day.blocks.filter(b=>!replace||(!responses.includes(b.type)&&!(group.mission&&["heading","text"].includes(b.type))));
    const questions:Block[]=group.questions.map(q=>{
      const field=q.type==="quiz"?"quiz_answer":q.type==="question"?"question":"";
      return {...block(q.type,q.text,q.options,field),...q,required:true};
    });
    if(group.mission)questions.unshift(block("heading",group.mission));
    if(group.steps)questions.push(block("text",group.steps));
    if(group.practice){
      questions.push(block("question","상품 후보",[],"product_candidate"),block("question","구매자가 불편해하는 점",[],"product_problem"));
    }
    if(group.quick)questions.push({...block("single","간편 미션 · "+group.quick.text,group.quick.options,"quick_mission"),required:false});
    if(group.quick||group.practice)for(const b of questions)if(b.type==="single"&&b.field!=="quick_mission"){b.field="practice_choice";b.required=false;}
    if(blocks.length+questions.length>40)throw Error("D-"+day.n+"의 블록은 최대 40개입니다.");
    const index=blocks.findIndex(b=>["login","intent","mission"].includes(b.type));
    blocks.splice(index<0?blocks.length:index,0,...questions);
    const readings=[...(day.readings??[])];
    if(group.reading&&!readings.some(r=>r.title===group.reading))
      readings.push({id:crypto.randomUUID(),title:group.reading,content:[{id:crypto.randomUUID(),type:"paragraph",content:""}]});
    return {...day,title:group.title||day.title,blocks,readings,chat:group.chat??day.chat,completion:group.completion??day.completion};
  })};
}
