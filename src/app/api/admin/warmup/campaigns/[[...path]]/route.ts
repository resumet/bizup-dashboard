import {randomBytes} from "node:crypto";
import {warmupHash} from "@/lib/warmup/ai-grant";
import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {access,AdminError,campaign,change,courses,report} from "@/lib/warmup/admin";
import {origin,ready} from "@/lib/warmup/public-server";
import {isSelectableCourse} from "@/lib/course-operations/course-status";
import {uploadLandingImage} from "@/lib/course-ad-landings/upload";
import {COURSE_DOCUMENT_IMAGE_BUCKET} from "@/lib/course-documents/server";
import {statuses} from "@/lib/warmup/model";

type Context={params:Promise<{path?:string[]}>};
function json(body:unknown,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});}
async function handler(req:NextRequest,{params}:Context){
  try{
    const {path=[]}=await params;
    const [id,op]=path;
    if(path.length>2)throw new AdminError("잘못된 요청입니다.");
    const isGet=req.method==="GET";
    if(!isGet&&(req.headers.get("origin")!==req.nextUrl.origin||req.headers.get("x-warmup")!=="1"))throw new AdminError("잘못된 요청입니다.",403);
    const a=await access();
    if(!id&&isGet){
      const [list,all]=await Promise.all([a.db.from("warmup_campaigns").select("id,course_id,slug,revision,status,published_at,scheduled_at,version,updated_at,title:draft->>title")
        .eq("workspace_id",a.workspace).order("updated_at",{ascending:false}),courses(a)]);
      if(list.error)throw list.error;
      const rows:((typeof list.data)[number]&{metrics:Awaited<ReturnType<typeof report>>["metrics"]})[]=[];
      for(let i=0;i<list.data.length;i+=4){
        rows.push(...await Promise.all(list.data.slice(i,i+4).map(async item=>({...item,metrics:(await report(a,item)).metrics}))));
      }
      return json({rows,courses:all.filter(c=>isSelectableCourse(c)||rows.some(row=>row.course_id===c.id)),permissions:a.permissions,origin:origin(),ready:ready()});
    }
    if(id==="image"&&req.method==="POST"){
      if(!a.permissions.edit)throw new AdminError("편집 권한이 필요합니다.",403);
      const form=await req.formData(),file=form.get("file"),course=form.get("course");
      if(!(file instanceof File)||!(await courses(a)).some(c=>c.id===course)||typeof course!=="string")throw new AdminError("강의와 이미지를 확인해 주세요.");
      try{return json({url:await uploadLandingImage(file,a.db.storage.from(COURSE_DOCUMENT_IMAGE_BUCKET),a.workspace,course,"warmup")});}
      catch(e){throw new AdminError((e as Error).message);}
    }
    if(!id&&req.method==="POST")return json(await change(a,await req.json(),null,"save"),201);
    const c=await campaign(a,id);
    if(op==="ai"&&req.method==="POST"){
      if(!a.permissions.edit)throw new AdminError("편집 권한이 필요합니다.",403);
      const {issue}=z.object({issue:z.boolean()}).parse(await req.json());
      const ticket=randomBytes(32).toString("hex");
      const expires=new Date(Date.now()+86400000).toISOString();
      const {data,error}=await a.db.from("warmup_campaigns").update({
        ai_key_hash:issue?warmupHash("ticket",ticket):null,
        ai_issued_by:issue?a.user.id:null,ai_expires_at:issue?expires:null
      }).eq("id",c.id).eq("workspace_id",a.workspace).eq("course_id",c.course_id).select("id").maybeSingle();
      if(error||!data)throw new AdminError("연동 설정을 변경하지 못했습니다.",409);
      return json(issue?{path:"/warmup-ai/"+c.id+"#"+ticket,expires}:{ok:true});
    }
    if(isGet&&!op)return json(c);
    if(isGet&&op==="report")return json(await report(a,c));
    if(op==="questions"&&req.method==="PATCH"){
      if(!a.permissions.questions)throw new AdminError("질문 관리 권한이 필요합니다.",403);
      const parsed=z.object({id:z.uuid(),visitor:z.uuid(),status:z.enum(statuses)}).safeParse(await req.json());
      if(!parsed.success)throw new AdminError("질문 상태를 확인해 주세요.");
      const q=parsed.data;
      const {error,data}=await a.db.from("warmup_events").update({question_status:q.status}).eq("campaign_id",c.id)
        .eq("event_name","question_submit").eq("id",q.id).eq("visitor_id",q.visitor).select("id").maybeSingle();
      if(error||!data)throw new AdminError("질문을 수정하지 못했습니다.");
      return json({ok:true});
    }
    if(req.method==="PATCH"&&!op||req.method==="POST"&&["publish","archive","unpublish"].includes(op)){
      return json(await change(a,await req.json(),c,op||"save"));
    }
    throw new AdminError("지원하지 않는 요청입니다.",404);
  }catch(error){
    return error instanceof AdminError?json({error:error.message},error.status):json({error:"캠페인을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."},500);
  }
}
export {handler as GET,handler as POST,handler as PATCH};
