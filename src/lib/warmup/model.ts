import { z } from "zod";
import { saveCourseDocumentSchema } from "@/lib/course-documents/validation";

export const numbers = [7,6,5,4,3,2,1] as const;
export const labels = {
  heading: "제목", text: "텍스트", image: "이미지", video: "영상", divider: "구분선", button: "버튼",
  objective:"객관식", single: "단일 선택", multi: "복수 선택", quiz: "OX 퀴즈", vote: "A/B 투표", comparison:"상품 비교", question: "주관식",
  mission: "미션 완료", login: "카카오 로그인", intent: "참석 예약",
};
export type Kind = keyof typeof labels;
export const choices: Kind[] = ["objective","single","multi","quiz","vote","comparison"];
export const responses: Kind[] = [...choices,"question"];
export const statuses = ["미확인","확인","라이브 답변 예정","답변 완료"] as const;
export const states = { draft:"초안", scheduled:"예약", published:"게시 중", archived:"종료" };
export type State = keyof typeof states;
export type Course = { banner_image_path?:string|null; updated_at?:string; free_kakao_room_1_short_link?:string|null; landing_page_link?:string|null; id:string; name:string; cohort:string|null; instructor_name:string|null; free_webinar_at:string|null; status:string };
export const slugSchema = z.string().min(2).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export function safeUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
  catch { return false; }
}
const url = z.string().max(2048).refine(s => !s || safeUrl(s));
const comparisonSchema=z.object({
  title:z.string().max(160), a:z.string().max(80), b:z.string().max(80), imageA:url,imageB:url,
  rows:z.array(z.object({label:z.string().max(80),a:z.string().max(240),b:z.string().max(240)})).min(1).max(20),
  note:z.string().max(500), reason:z.string().max(240), reasons:z.array(z.string().max(160)).min(2).max(20),
});
const blockSchema = z.object({
  id:z.uuid(), type:z.enum(Object.keys(labels) as [Kind,...Kind[]]), text:z.string().max(4000),
  url, options:z.array(z.string().max(160)).max(20), answer:z.enum(["O","X"]).optional(),
  sourceId:z.string().max(100).optional(),placeholder:z.string().max(500).optional(),maxLength:z.number().int().min(1).max(1000).optional(),
  minSelections:z.number().int().min(1).max(20).optional(),maxSelections:z.number().int().min(1).max(20).optional(),
  voteHeaders:z.array(z.string().max(160)).length(3).optional(),note:z.string().max(500).optional(),
  correctIndex:z.number().int().min(0).max(19).optional(), voteRows:z.array(comparisonSchema.shape.rows.element).max(20).optional(),
  comparison:comparisonSchema.optional(), explanation:z.string().max(1000).optional(), required:z.boolean(), field:z.string().regex(/^[a-z_]{0,50}$/),
}).refine(b=>b.type!=="comparison"||!!b.comparison,"상품 비교표가 필요합니다.");
export type Block = z.infer<typeof blockSchema>;
const readingSchema = saveCourseDocumentSchema.extend({ id:z.uuid() })
  .refine(article=>article.content.length>0,"글 본문을 입력해 주세요.");
export type Reading = z.infer<typeof readingSchema>;
export type PublicReading = Reading & { day:number };
export const readingPath = (slug:string,id:string) => "/challenge/"+slug+"/read/"+id;
export const draftSchema = z.object({
  og:z.object({title:z.string().trim().max(150),description:z.string().trim().max(300),image:url}).optional(),
  title:z.string().trim().min(1).max(150), cover:url, intro:z.string().max(1500), cta:z.string().max(70),
  homeTitle:z.string().max(150).optional(),subtitle:z.string().max(250).optional(),
  finale:z.object({title:z.string().max(200),message:z.string().max(4000),image:url,alt:z.string().max(300),next:z.string().max(100)}).optional(),
  days:z.array(z.object({ n:z.number().int(), title:z.string().max(100), unlock:z.iso.datetime(),
    submitLabel:z.string().max(80).optional(),responseTitle:z.string().max(200).optional(),showScore:z.boolean().optional(),showFeedback:z.boolean().optional(),
    completionTitle:z.string().max(200).optional(),completionAlt:z.string().max(300).optional(),nextLabel:z.string().max(100).optional(),
    assetNotes:z.string().max(12000).optional(),markdown:z.boolean().optional(),
    responseMessage:z.string().max(4000).optional(),completionImage:url.optional(),
    chat:z.string().max(10000).optional(),completion:z.string().max(4000).optional(),
    readings:z.array(readingSchema).optional(), blocks:z.array(blockSchema).max(40) })).length(7),
}).refine(d=>{
  const ids=d.days.flatMap(day=>[...day.blocks,...(day.readings??[])].map(item=>item.id));
  return d.days.every((day,i)=>day.n===numbers[i]) && new Set(ids).size===ids.length;
});
export type Draft = z.infer<typeof draftSchema>;
export type Day = Draft["days"][number];
export type Snapshot = Draft & { instructor:string; course:string; cohort:string; eventAt:string };
type PublicDay = Omit<Day,"readings"> & {locked?:boolean; readings?:Pick<Reading,"id"|"title">[]};
export type PublicCampaign = Omit<Snapshot,"days"> & { signupLink?:string; chatLink?:string; slug:string; version:number; loginReady:boolean; days:PublicDay[] };
export type Campaign = { id:string; course_id:string; slug:string; draft:Draft; status:State; revision:number;
  version:number; published_at:string|null; updated_at:string; published:Snapshot|null; scheduled_at:string|null };
export type Progress = { done:number[]; answers:Record<string,string[]>; videos:string[]; intent:boolean; loggedIn:boolean };
export const emptyProgress:Progress = {done:[],answers:{},videos:[],intent:false,loggedIn:false};
export const ko = (value:number) => value.toLocaleString("ko-KR");
export const percent = (n:number,d:number) => d ? (n/d).toLocaleString("ko-KR",{style:"percent",maximumFractionDigits:1}) : "—";
export function localTime(iso:string) {
  return new Date(Date.parse(iso)+32400000).toISOString().slice(0,16);
}
export function unlockAt(iso:string,n:number) {
  return new Date(Date.parse(localTime(iso).slice(0,10)+"T00:00:00+09:00")-n*86400000).toISOString();
}
export function block(type:Kind, text="", options:string[]=[],field=""):Block {
  if(type==="comparison")return {
    id:crypto.randomUUID(),type,text:text||"어떤 상품을 먼저 조사하시겠어요?",field:"selected_product",url:"",required:true,
    options:["A","B","아직 판단하기 어렵다"],
    comparison:{title:"두 상품의 조건을 비교해 보세요",a:"상품 A",b:"상품 B",imageA:"",imageB:"",
      rows:[
        {label:"상품",a:"일반 노트북 거치대",b:"특정 규격의 대형 노트북용 거치대"},
        {label:"판매가",a:"15,900원",b:"49,900원"},
        {label:"검색 수요",a:"높음",b:"상대적으로 낮음"},
        {label:"경쟁 상품",a:"많음",b:"상대적으로 적음"},
        {label:"예상 주문당 잔액",a:"2,000원",b:"12,000원"},
      ],note:"연습용 가상 데이터입니다.",reason:"그렇게 선택한 이유는 무엇인가요?",
      reasons:["판매량","경쟁 강도","주문당 잔액","익숙한 상품","직감","정보 부족"]},
    explanation:"저라면 B부터 조사해 보겠습니다. 필요한 사람이 분명하고 경쟁이 상대적으로 적으며 한 건당 남는 금액도 크기 때문입니다. 다만 실제 구매자가 충분한지는 더 알아봐야겠죠. 대형 노트북 사용자들이 어떤 규격을 찾는지, 기존 상품에 어떤 불편을 느끼는지 후기부터 읽어보겠습니다.",
  };
  return { id:crypto.randomUUID(),type,text,field,url:"",required:choices.includes(type),
    options: type==="quiz"?["O","X"]:options.length?options:choices.includes(type)?["선택지 A","선택지 B"]:[],
    ...(type==="objective"?{correctIndex:0,explanation:""}:{}),
    ...(type==="quiz"?{answer:"O",explanation:""}:{}) };
}
export function defaultTitle(c:Course){
  return (/초코라떼/.test(c.instructor_name+" "+c.name)?"초코라떼 수동구매대행":c.instructor_name||c.name)+" 7일 스타트 챌린지";
}
export function template(c:Course):Draft {
  const content:[string,Block[]][]=[
    ["나의 출발점",[
      block("text","지금까지의 경험과 가장 궁금한 점을 알려주세요."),
      block("single","어디까지 해보셨나요?",["처음이에요","알아보는 중이에요","직접 판매해 봤어요"],"experience_level"),
      block("single","가장 큰 고민은 무엇인가요?",["상품 찾기","시간 부족","판매 가능성","상품 등록","초기 비용","기타"],"primary_pain_point")]],
    ["오해 깨기",[{...block("quiz","구매대행은 판매 전에 모든 상품의 재고를 미리 확보해야 한다.",[],"quiz_answer"),
      answer:"X",explanation:"구매대행은 고객의 주문을 받은 뒤 상품 구매를 대행할 수 있습니다."}]],
    ["내가 고른 상품",[block("vote","처음 판매한다면 어떤 상품을 고르시겠어요?",["A · 가볍고 배송이 쉬운 상품","B · 단가가 높은 대형 상품"],"selected_product")]],
    ["나와 비슷한 사례",[block("text","퇴근 후 한 시간씩 판매 준비를 하는 직장인과 아이를 재운 뒤 상품을 찾는 부모님은 하루 일과에 맞춰 시작 방법을 정합니다."),
      block("single","나와 가까운 유형은?",["직장인","육아와 병행","전업 도전","기존 판매자","기타"],"customer_type")]],
    ["판매의 전체 흐름",[block("text","상품 찾기 → 판매 가능성 판단 → 상품 등록 → 주문 → 반복"),
      block("single","가장 어려워 보이는 단계는?",["상품 찾기","판매 가능성 판단","상품 등록","주문 처리","꾸준히 반복하기"],"difficult_stage")]],
    ["시작을 망설이는 이유",[block("multi","무엇이 걸리나요?",["시간 부족","초기 비용","상품 찾기","판매에 대한 걱정","기타"],"objection"),
      block("question","강사에게 질문을 남겨주세요.",[],"question")]],
    ["내일 라이브에서 만나요",[block("text","무료특강에서 상품을 고르는 기준과 주문까지의 과정을 함께 살펴봅니다."),
      block("login","카카오로 참여 기록 연결하기"),block("intent","무료특강 참석 예약하기",[],"attendance_intent")]],
  ];
  return {title:defaultTitle(c),cover:"",intro:"하루 한 가지 미션으로 무료특강을 준비해 보세요.",cta:"오늘의 미션 시작하기",
    days:numbers.map((n,i)=>({n,title:content[i][0],unlock:unlockAt(c.free_webinar_at!,n),blocks:[...content[i][1],block("mission","미션 완료하기")]}))};
}
export function readingReady(r:Reading){
  return r.content.some(b=>b.type!=="paragraph"||!!b.content.trim());
}
export function snapshot(draft:Draft,c:Course):Snapshot {
  if(!c.instructor_name?.trim() || !c.cohort?.trim() || !c.free_webinar_at) throw Error("강사, 기수, 무료특강 일시를 강의 정보에서 확인해 주세요.");
  if(!draft.intro.trim() || !draft.cta.trim()) throw Error("인트로 문구와 CTA 문구가 필요합니다.");
  const summary={...draft,days:draft.days.map(day=>({...day,readings:day.readings?.map(({id,title})=>({id,title}))}))};
  if(JSON.stringify(summary).length>150000)
    throw Error("추가 글 본문을 제외한 캠페인 내용을 150,000자 이내로 줄여 주세요.");
  let previous=0;
  for(const day of draft.days){
    const invalid=(reason:string)=>Error("D-"+day.n+" · "+reason);
    const time=Date.parse(day.unlock);
    if(time<=previous||time>=Date.parse(c.free_webinar_at)) throw invalid("공개 시각은 순서대로 특강 시작 전에 설정해 주세요.");
    previous=time;
    if(!day.title.trim()||day.blocks.filter(b=>b.type==="mission").length!==1||!day.blocks.some(b=>!["divider","mission","login"].includes(b.type))) throw invalid("제목과 콘텐츠, 미션 완료 버튼 1개가 필요합니다.");
    for(const b of day.blocks) {
      if(!["divider","image","video"].includes(b.type)&&!b.text.trim()) throw invalid(labels[b.type]+" 문구를 입력해 주세요.");
      if(["image","video","button"].includes(b.type)&&!safeUrl(b.url)) throw invalid("HTTPS 주소가 필요합니다.");
      if(choices.includes(b.type)&&(b.options.length<2||b.options.some(o=>!o.trim())||new Set(b.options.map(o=>o.trim())).size!==b.options.length)) throw invalid("서로 다른 선택지를 2개 이상 입력해 주세요.");
      if(b.type==="objective"&&(b.correctIndex===undefined||!b.options[b.correctIndex])) throw invalid("객관식 정답을 선택해 주세요.");
      if(b.type==="vote"&&b.voteRows?.some(row=>![row.label,row.a,row.b].every(v=>v.trim())))throw invalid("A/B 투표 표의 빈칸을 채워 주세요.");
      if(b.type==="quiz"&&(!b.answer||b.options.join(",")!=="O,X")) throw invalid("O/X 정답을 선택해 주세요.");
      if(b.type==="comparison"){
        const t=b.comparison;
        if(!t||![t.title,t.a,t.b,t.reason,...t.rows.flatMap(r=>[r.label,r.a,r.b])].every(v=>v.trim()))
          throw invalid("비교표와 선택 이유 질문을 모두 입력해 주세요.");
        if(t.reasons.some(v=>!v.trim())||new Set(t.reasons.map(v=>v.trim())).size!==t.reasons.length)
          throw invalid("선택 이유는 빈칸이나 중복 없이 입력해 주세요.");
      }
      if(b.type==="vote"&&b.options.length!==2) throw invalid("A/B 투표는 두 가지 선택지가 필요합니다.");
      if(b.type==="intent"&&day.n!==1) throw invalid("참석 예약은 D-1에만 가능합니다.");
    }
  }
  const days=draft.days.map(day=>({...day,readings:day.readings?.filter(readingReady),blocks:day.blocks.map(b=>({...b,...(b.comparison?{comparison:{...b.comparison,reasons:b.comparison.reasons.map(v=>v.trim())}}:{}),options:b.options.map(v=>v.trim())}))}));
  return {...draft,days,instructor:c.instructor_name,course:c.name,cohort:c.cohort,eventAt:c.free_webinar_at};
}
export function campaignShare(c:Pick<Draft,"og"|"title"|"cover"|"intro"|"subtitle">) {
  const title=c.og?.title.trim()||c.title;
  const description=c.og?.description.trim()||c.subtitle?.trim()||c.intro.replace(/\s+/g," ").trim().slice(0,160)||title;
  return {title,description,image:c.og?.image||c.cover};
}
export function publicView(s:Snapshot,slug:string,version:number,loginReady:boolean,now=Date.now()):PublicCampaign {
  return {...s,finale:Date.parse(s.days[6].unlock)<=now?s.finale:undefined,slug,version,loginReady,days:s.days.map(d=>{
    const locked=Date.parse(d.unlock)>now;
    const visible={...d};delete visible.chat;delete visible.assetNotes;
    return {...visible, responseTitle:locked?undefined:d.responseTitle,completionTitle:locked?undefined:d.completionTitle,completionAlt:locked?undefined:d.completionAlt,completionImage:locked?undefined:d.completionImage,responseMessage:locked?undefined:d.responseMessage,completion:locked?undefined:d.completion, locked, title:locked?"":d.title,readings:locked?[]:d.readings?.map(({id,title})=>({id,title})),blocks:locked?[]:d.blocks.map(b=>{
      const copy={...b}; delete copy.answer;delete copy.correctIndex; delete copy.explanation;return copy;
    })};
  })};
}
export function publicReading(snapshot:Snapshot,id:string,now=Date.now()):PublicReading|null {
  for(const day of snapshot.days){
    if(Date.parse(day.unlock)>now)continue;
    const reading=day.readings?.find(item=>item.id===id);
    if(reading)return {...reading,day:day.n};
  }
  return null;
}
export function statusAt(c:Pick<Campaign,"status"|"scheduled_at">,now=Date.now()):State {
  return c.status==="scheduled"&&c.scheduled_at&&Date.parse(c.scheduled_at)<=now?"published":c.status;
}
export function canComplete(day:Pick<Day,"blocks">,p:Progress) {
  const practice=day.blocks.filter(b=>["practice_choice","product_candidate","product_problem"].includes(b.field));
  const quick=day.blocks.find(b=>b.field==="quick_mission");
  if(practice.length&&!practice.every(b=>p.answers[b.id]?.length)&&!(quick&&p.answers[quick.id]?.length))return false;
  return day.blocks.every(b=>!b.required || (b.type==="video"?p.videos.includes(b.id):b.type==="intent"?p.intent:b.type==="login"?p.loggedIn:!responses.includes(b.type)||!!p.answers[b.id]?.length));
}
