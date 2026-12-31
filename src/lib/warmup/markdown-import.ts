import {load,JSON_SCHEMA} from "js-yaml";
import {z} from "zod";
import {block,draftSchema,localTime,safeUrl,unlockAt,type Draft,type Block} from "./model";

const text=z.string().trim().min(1);
const url=text.refine(safeUrl,"HTTPS 주소만 사용할 수 있습니다.").nullish();
const image=z.object({url,alt:z.string().optional(),prompt:z.string().optional(),status:z.string().optional()});
const end=z.object({title:text,message_markdown:text,image:image.nullish(),next_button:text.optional()});
const types={single_select:"single",multi_select:"multi",multiple_choice:"objective",text:"question",ox_quiz:"quiz",ab_vote:"vote"} as const;
const question=z.object({
  id:text.max(100),type:z.enum(["single_select","multi_select","multiple_choice","text","ox_quiz","ab_vote"]),
  prompt:text.max(4000),required:z.boolean(),placeholder:z.string().optional(),max_length:z.number().int().min(1).max(1000).optional(),
  options:z.array(z.object({id:text,label:text.max(160),image_url:url,image_prompt:z.string().optional()})).max(20).default([]),
  min_selections:z.number().int().positive().optional(),max_selections:z.number().int().positive().optional(),
  correct_option_id:text.optional(),explanation:text.optional(),note:text.optional(),
  comparison_table:z.object({headers:z.array(text).length(3),rows:z.array(z.tuple([text,text,text])).min(1).max(20)}).optional(),
});
const schema=z.object({schema_version:z.literal("1.0"),content_type:z.literal("bizup_7day_challenge"),challenge:z.object({
  title:text,subtitle:z.string().optional(),instructor:text,start_date:text,end_date:text,webinar:z.object({starts_at:z.iso.datetime({offset:true})}),
  home:z.object({title:text,body_markdown:text,start_button:text}),
  days:z.array(z.object({
    day:z.number().int(),dday:text,date:text,title:text,body_markdown:text.max(4000),notification_markdown:text.optional(),
    body_media:z.array(z.object({type:z.enum(["image","video"]),url,status:z.string().optional(),title:z.string().optional(),script:z.string().optional(),prompt:z.string().optional()})).max(12).default([]),
    questions:z.array(question).min(1).max(38),
    response_completion:z.object({title:text,message_markdown:text,submit_button:text.optional(),show_score:z.boolean().optional(),show_question_feedback:z.boolean().optional()}),
    mission_completion:end.extend({button_label:text.optional(),all_days_completed:end.optional()}),
    recommended_reading:z.object({title:text.max(200),body_markdown:text.max(20000)}).nullish(),
  })).length(7),
})});

function convert(q:z.infer<typeof question>,old?:Block):Block{
  const fail=(s:string):never=>{throw Error(q.id+" · "+s);};
  const type=types[q.type],values=q.options.map(o=>o.label),keys=q.options.map(o=>o.id);
  if(type!=="question"&&(values.length<2||new Set(values).size!==values.length||new Set(keys).size!==keys.length))fail("선택지와 식별자를 확인해 주세요.");
  const b=block(type,q.prompt,values,type==="question"?"question":type==="vote"?"selected_product":"");
  b.sourceId=q.id;
  b.required=q.required;
  if(old?.type===type){b.id=old.id;b.field=old.field;}
  if(type==="quiz"||type==="objective"){
    const i=keys.indexOf(q.correct_option_id??"");
    if(i<0||!q.explanation)fail("정답과 해설이 필요합니다.");
    if(type==="quiz"){
      if(keys.length!==2||!keys.includes("O")||!keys.includes("X"))fail("O/X 선택지를 확인해 주세요.");
      b.answer=keys[i] as "O"|"X";
    }else b.correctIndex=i;
    b.explanation=q.explanation;
  }
  if(type==="question"){b.maxLength=q.max_length;b.placeholder=q.placeholder;}
  if(type==="multi"){
    b.minSelections=q.min_selections??1;b.maxSelections=q.max_selections??values.length;
    if(b.minSelections>b.maxSelections||b.maxSelections>values.length)fail("복수 선택 범위를 확인해 주세요.");
  }
  if(type==="vote"){
    if(values.length!==2||!q.comparison_table)fail("A/B 투표는 두 선택지와 비교표가 필요합니다.");
    b.voteRows=q.comparison_table!.rows.map(([label,a,b])=>({label,a,b}));
    b.voteHeaders=q.comparison_table!.headers;b.note=q.note;
  }
  return b;
}

export function importMarkdown(raw:string,previous:Draft,agent=false){
  const fences=[...raw.replace(/\r\n?/g,"\n").matchAll(/^`{3}ya?ml[ \t]*\n([\s\S]*?)^`{3}[ \t]*$/gim)];
  if(fences.length!==1)throw Error("v1.0 형식의 YAML 코드 블록이 한 개 있는 MD 파일을 선택해 주세요.");
  const parsed=schema.safeParse(load(fences[0][1],{schema:JSON_SCHEMA,maxDepth:25}));
  if(!parsed.success){const issue=parsed.error.issues[0];throw Error(issue.path.join(".")+" · "+issue.message);}
  const c=parsed.data.challenge;
  const ids=new Set<string>();
  const date=(n:number)=>localTime(unlockAt(c.webinar.starts_at,n)).slice(0,10);
  if(c.start_date!==date(7)||c.end_date!==date(1))throw Error("챌린지 기간과 웨비나 날짜를 확인해 주세요.");
  const days=previous.days.map((day,i)=>{
    const src=c.days[i],n=day.n;
    if(src.day!==i+1||src.dday!=="D-"+n||src.date!==date(n))throw Error("D-"+n+" 날짜 또는 순서가 맞지 않습니다.");
    const r=src.response_completion,m=src.mission_completion;
    const blocks:Block[]=[block("text",src.body_markdown)];
    for(const media of src.body_media){
      if(media.url&&(!media.status||media.status==="ready"))blocks.push({...block(media.type,media.title??""),url:media.url});
    }
    for(const b of day.blocks)if(["image","video"].includes(b.type)&&b.url&&!blocks.some(x=>x.url===b.url))blocks.push(b);
    for(const q of src.questions){
      if(ids.has(q.id))throw Error("중복된 질문 ID · "+q.id);
      ids.add(q.id);
      blocks.push(convert(q,day.blocks.find(b=>b.sourceId===q.id)));
    }
    blocks.push(...day.blocks.filter(b=>b.type==="login"||b.type==="intent"));
    blocks.push({...day.blocks.find(b=>b.type==="mission")??block("mission"),text:m.button_label??"미션 완료"});
    const readings=[...(day.readings??[])],article=src.recommended_reading;
    if(article){
      const old=readings.find(a=>a.title===article.title);
      if(!old)readings.push({id:crypto.randomUUID(),title:article.title,content:[{id:crypto.randomUUID(),type:"paragraph",content:article.body_markdown}]});
      else if(old.content.length===1&&old.content[0].type==="paragraph")readings[readings.indexOf(old)]={...old,content:[{...old.content[0],content:article.body_markdown}]};
    }
    const assetNotes=[...src.body_media.map(v=>v.script||v.prompt),...src.questions.flatMap(q=>q.options.map(o=>o.image_prompt)),m.image?.prompt,m.all_days_completed?.image?.prompt].filter(Boolean).join("\n\n");
    return {...day,blocks,readings,title:src.title,markdown:true,assetNotes,
      chat:src.notification_markdown?.replaceAll("{{challenge_link}}","[챌린지 링크]")??day.chat,
      submitLabel:r.submit_button,responseTitle:r.title,responseMessage:r.message_markdown,showScore:r.show_score,showFeedback:r.show_question_feedback,
      completionTitle:m.title,completion:m.message_markdown,completionImage:(m.image?.status!=="needs_asset"&&m.image?.url)||day.completionImage,
      completionAlt:m.image?.alt,nextLabel:m.next_button};
  });
  const finish=c.days[6].mission_completion.all_days_completed;
  const draft=draftSchema.safeParse({...previous,title:agent?previous.title:c.title,subtitle:c.subtitle,homeTitle:c.home.title,
    intro:c.home.body_markdown,cta:c.home.start_button,days,finale:finish?{title:finish.title,message:finish.message_markdown,
    image:finish.image?.status==="needs_asset"?"":finish.image?.url??"",alt:finish.image?.alt??"",next:finish.next_button??"챌린지 홈으로 돌아가기"}:undefined});
  if(!draft.success){const issue=draft.error.issues[0];throw Error(issue.path.join(".")+" · "+issue.message);}
  return {draft:draft.data,instructor:c.instructor,webinar:c.webinar.starts_at,count:ids.size};
}
