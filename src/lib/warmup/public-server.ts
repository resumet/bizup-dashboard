import "server-only";
import {COURSE_BANNER_BUCKET} from "@/lib/course-operations/banner";
import { createHmac,randomBytes,randomUUID,timingSafeEqual } from "node:crypto";
import { NextRequest,NextResponse } from "next/server";
import { z } from "zod";
import { callbackPath,fetchKakaoAccount } from "@/lib/course-ad-landings/oauth";
import { applicantEmailKey,applicantPhoneKey } from "@/lib/free-students/unpaid";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeUrl, slugSchema,statusAt,type Campaign, type Snapshot } from "./model";
import { progressOf,type Write,type EventRow } from "./participation";

export function origin(){
  return new URL(process.env.WARMUP_PUBLIC_ORIGIN||process.env.COURSE_AD_PUBLIC_ORIGIN||"https://bizupclass.net").origin;
}
function settings(){
  const own=process.env.WARMUP_KAKAO_REST_KEY?.trim();
  return {key:own||process.env.COURSE_AD_KAKAO_REST_KEY?.trim(),
    secret:own?process.env.WARMUP_KAKAO_CLIENT_SECRET:process.env.COURSE_AD_KAKAO_CLIENT_SECRET};
}
export function ready(){return !!settings().key;}
export type Live = Pick<Campaign,"id"|"slug"|"version"> & {published:Snapshot;signupLink?:string;chatLink?:string};
export async function live(slug:string,withLinks=false):Promise<Live|null>{
  if(!slugSchema.safeParse(slug).success)return null;
  const db=createAdminClient();
  const table=db.from("warmup_campaigns");
  const query=withLinks?table.select("id,slug,published,status,scheduled_at,version,courses(free_kakao_room_1_short_link,landing_page_link,banner_image_path)"):table.select("id,slug,published,status,scheduled_at,version");
  const {data,error}=await query.eq("slug",slug).in("status",["published","scheduled"]).maybeSingle();
  if(error)throw Error("campaign");
  if(!data?.published||statusAt(data)!=="published")return null;
  const course="courses" in data?data.courses:null;
  const links=Array.isArray(course)?course[0]:course;
  const link=links?.free_kakao_room_1_short_link?.trim();
  const signup=links?.landing_page_link?.trim();
  const path=links?.banner_image_path;
  const cover=path?(await db.storage.from(COURSE_BANNER_BUCKET).createSignedUrl(path,3600)).data?.signedUrl??"":"";
  return {...data,published:{...data.published,cover},signupLink:signup&&safeUrl(signup)?signup:undefined,chatLink:link&&safeUrl(link)?link:undefined};
}
function sign(value:string){
  return createHmac("sha256",process.env.SUPABASE_SERVICE_ROLE_KEY!).update("warmup-v1:"+value).digest("base64url");
}
function verify(value:string){
  const i=value.lastIndexOf(".");
  if(i<1)return null;
  const raw=value.slice(0,i),expected=Buffer.from(sign(raw)),actual=Buffer.from(value.slice(i+1));
  return actual.length===expected.length&&timingSafeEqual(expected,actual)?raw:null;
}
const cookieOptions=(path:string,maxAge:number)=>({httpOnly:true,path,secure:origin().startsWith("https:"),sameSite:"lax" as const,maxAge});
export function visitor(req:NextRequest,c:Live){
  const raw=verify(req.cookies.get("warmup_"+c.id)?.value||"");
  const [id,campaign,expires]=raw?.split(".")??[];
  return campaign===c.id&&Number(expires)>Date.now()&&z.uuid().safeParse(id).success?id:null;
}
export function setVisitor(response:NextResponse,c:Live,id:string){
  const raw=[id,c.id,Date.now()+90*86400000].join(".");
  response.cookies.set("warmup_"+c.id,raw+"."+sign(raw),cookieOptions("/api/public/warmup/"+c.slug,90*86400));
}

export async function readProgress(c:Live,id:string){
  const db=createAdminClient();
  const me=await db.from("warmup_visitors").select("kakao_id").eq("campaign_id",c.id).eq("id",id).maybeSingle();
  if(me.error)throw Error("profile");
  let ids=[id];
  if(me.data?.kakao_id){
    const linked=await db.from("warmup_visitors").select("id").eq("campaign_id",c.id).eq("kakao_id",me.data.kakao_id);
    if(linked.error)throw Error("visitors");
    ids=linked.data.map(v=>v.id);
  }
  const rows:EventRow[]=[];
  for(;;){
    const events=await db.from("warmup_events").select("event_name,day_number,block_id,metadata")
      .eq("campaign_id",c.id).in("visitor_id",ids)
      .in("event_name",["mission_complete","video_progress","survey_submit","vote_submit","question_submit","quiz_submit","attendance_intent"])
      .order("created_at").order("id").range(rows.length,rows.length+499);
    if(events.error)throw Error("history");
    rows.push(...events.data as EventRow[]);
    if(events.data.length<500)break;
  }
  return progressOf(rows,!!me.data?.kakao_id);
}

export async function record(req:NextRequest,c:Live,id:string,event:Write,profile?:{id:string;name:string;phone:string;email:string}){
  const ip=req.headers.get("x-vercel-forwarded-for")||req.headers.get("x-real-ip")||"local";
  const bucket=sign(c.id+":"+(event.name==="campaign_enter"?"enter:"+ip:id));
  const {data,error}=await createAdminClient().rpc("warmup_record",{p_campaign:c.id,p_version:c.version,p_visitor:id,
    p_bucket:bucket,p_event:event,p_profile:profile??null});
  if(error)throw Error("record");
  return data as string;
}
function redirect(url:URL){
  const r=NextResponse.redirect(url,303);
  r.headers.set("Cache-Control","private, no-store");r.headers.set("Referrer-Policy","no-referrer");
  return r;
}
export function startLogin(c:Live,id:string,day:number){
  const state="warmup."+randomBytes(30).toString("base64url");
  const raw=Buffer.from(JSON.stringify({state,slug:c.slug,visitor:id,day,expires:Date.now()+600000})).toString("base64url");
  const url=new URL("https://kauth.kakao.com/oauth/authorize");
  url.search=new URLSearchParams({client_id:settings().key!,redirect_uri:origin()+callbackPath,response_type:"code",scope:"name,phone_number,account_email",state}).toString();
  const response=redirect(url);
  response.cookies.set("warmup_state",raw+"."+sign(raw),cookieOptions(callbackPath,600));
  return response;
}
export async function warmupCallback(req:NextRequest){
  const query=req.nextUrl.searchParams;
  const raw=verify(req.cookies.get("warmup_state")?.value||"");
  const pending=raw&&JSON.parse(Buffer.from(raw,"base64url").toString());
  if(!pending||pending.state!==query.get("state")||pending.expires<Date.now()){
    return new Response("인증이 만료되었습니다. 챌린지에서 다시 로그인해 주세요.",{status:400,headers:{"Cache-Control":"no-store"}});
  }
  const url=new URL("/challenge/"+pending.slug+"/day/"+pending.day,origin());
  let result="failed";
  try{
    const code=query.get("code"),{key,secret}=settings();
    const c=await live(pending.slug);
    if(!code||query.has("error"))result="cancelled";
    else if(c&&key){
      const {id,account}=await fetchKakaoAccount(code,origin(),key,secret);
      const phone=applicantPhoneKey(account?.phone_number);
      if(!Number.isSafeInteger(id)||!phone||!account?.name?.trim())result="missing";
      else {
        const saved=await record(req,c,pending.visitor,{name:"login_complete",id:randomUUID(),day:pending.day},
          {id:String(id),phone,name:account.name.trim(),email:applicantEmailKey(account.email)});
        if(saved==="ok")result="complete";
      }
    }
  }catch { result="failed"; }
  url.searchParams.set("login",result);
  const response=redirect(url);
  response.cookies.set("warmup_state","",cookieOptions(callbackPath,0));
  return response;
}
