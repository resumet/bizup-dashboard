import {randomUUID} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {emptyProgress,publicReading,publicView} from "@/lib/warmup/model";
import {inputSchema,validateAction} from "@/lib/warmup/participation";
import {live,origin,readProgress,ready,record,setVisitor,startLogin,visitor} from "@/lib/warmup/public-server";

type Context={params:Promise<{slug:string;action?:string[]}>};
function json(value:unknown,status=200){
  return NextResponse.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
}
function error(message:string,status=400){return json({error:message},status);}
async function handle(req:NextRequest,{params}:Context){
  try {
    const {slug,action=[]}=await params;
    const reading=req.method==="GET"&&action.length===2&&action[0]==="read";
    if(action.length>1&&!reading)return error("잘못된 주소입니다.",404);
    if(req.method==="POST"&&req.headers.get("origin")!==origin())return error("접근할 수 없습니다.",403);
    const c=await live(slug,req.method==="GET"&&!action.length);
    if(!c)return error("공개 중인 캠페인이 없습니다.",404);
    const route=action[0], prior=visitor(req,c);
    if(req.method==="GET"){
      if(reading){
        const article=publicReading(c.published,action[1]);
        return article?json(article):error("공개 중인 글이 없습니다.",404);
      }
      if(!route)return json({...publicView(c.published,c.slug,c.version,ready()),signupLink:c.signupLink,chatLink:c.chatLink});
      if(route==="progress")return json(prior?await readProgress(c,prior):emptyProgress);
      return error("잘못된 주소입니다.",404);
    }
    const login=route==="login";
    if(!login&&!req.headers.get("content-type")?.startsWith("application/json"))return error("입력 형식을 확인해 주세요.");
    if(Number(req.headers.get("content-length"))>16000)return error("입력이 너무 깁니다.",413);
    const parsed=inputSchema.safeParse(login?{...Object.fromEntries(await req.formData()),name:"login_click",
      day:Number(req.nextUrl.searchParams.get("day")),version:Number(req.nextUrl.searchParams.get("version")),id:randomUUID()}:await req.json().catch(()=>null));
    if(!parsed.success)return error("입력 내용을 확인해 주세요.");
    const input=parsed.data;
    const endpoint={response:"response",mission_complete:"mission",attendance_intent:"attendance-intent",login_click:"login"};
    if((Object.hasOwn(endpoint,input.name)?endpoint[input.name as keyof typeof endpoint]:"event")!==route)return error("지원하지 않는 동작입니다.");
    if(input.version!==c.version)return error("새 내용이 게시됐습니다. 새로고침해 주세요.",409);
    if(!prior&&input.name!=="campaign_enter")return error("다시 접속해 주세요.",401);
    const id=prior||randomUUID();
    const progress=input.name==="mission_complete"?await readProgress(c,id):emptyProgress;
    const event=validateAction(c.published,input,progress);
    if(!event)return error("공개 일정과 필수 참여 항목을 확인해 주세요.");
    const result=await record(req,c,id,event);
    if(result==="limited")return error("잠시 후 다시 시도해 주세요.",429);
    if(result!=="ok")return error("새로고침 후 다시 참여해 주세요.",409);
    if(login&&ready())return startLogin(c,id,input.day!);
    const restored=event.name==="campaign_enter"&&prior?await readProgress(c,id):emptyProgress;
    const marks:Record<string,boolean>={};
    const feedback:Record<string,string>={};
    if(event.name==="campaign_enter"&&prior){
      for(const day of c.published.days){
        if(Date.parse(day.unlock)>Date.now())continue;
        for(const b of day.blocks){
          const saved=restored.answers[b.id];
          if((b.type==="quiz"||b.type==="objective")&&saved?.length===1&&b.options.includes(saved[0])){
            marks[b.id]=saved[0]===(b.type==="quiz"?b.answer:b.options[b.correctIndex!]);
            if(day.showFeedback!==false)feedback[b.id]=(marks[b.id]?"정답입니다. ":"아쉽게도 오답입니다. ")+(b.explanation??"");
          }
          if(b.type==="comparison"&&b.explanation&&saved?.length===2&&b.options.includes(saved[0])&&b.comparison?.reasons.includes(saved[1]))
            feedback[b.id]=b.explanation;
        }
      }
    }
    const quiz=event.name==="quiz_submit"||event.meta?.field==="comparison"?c.published.days.find(d=>d.n===event.day)?.blocks.find(b=>b.id===event.block):null;
    const res=json({ok:true,...(quiz?{correct:event.meta?.correct,explanation:quiz.explanation}:{}),
      ...(event.name==="campaign_enter"?{progress:restored,feedback,marks}:{})});
    if(event.name==="campaign_enter")setVisitor(res,c,id);
    return res;
  } catch{return error("잠시 후 다시 시도해 주세요.",503);}
}
export {handle as GET,handle as POST};
