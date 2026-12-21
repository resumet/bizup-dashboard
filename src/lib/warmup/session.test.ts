import test from "node:test";
import assert from "node:assert/strict";
import {NextRequest} from "next/server";
import {POST} from "@/app/api/public/warmup/[slug]/[[...action]]/route";
import {GET as callback} from "@/app/api/kakao/callback/route";
import {snapshot,template} from "./model";
import {visitor} from "./public-server";

test("서명된 방문 쿠키와 카카오 인증 왕복, state 위조 차단과 서버측 계정 연결",async t=>{
  const prior=process.env;
  const origin="https://bizupclass.net";
  process.env={...prior,NEXT_PUBLIC_SUPABASE_URL:"https://local.invalid",SUPABASE_SERVICE_ROLE_KEY:"local-test",
    WARMUP_PUBLIC_ORIGIN:origin,WARMUP_KAKAO_REST_KEY:"local-key"};
  t.after(()=>{process.env=prior;});
  const course={id:crypto.randomUUID(),name:"강의",instructor_name:"테스트",cohort:"1",free_webinar_at:"2025-01-01T08:00:00Z",status:"ongoing"};
  const published=snapshot({...template(course),cover:"https://example.org/test.webp"},course);
  const c={id:crypto.randomUUID(),slug:"test",version:1,status:"published",published};
  const writes:{p_visitor:string;p_profile:null|{id:string;phone:string};p_event:{name:string}}[]=[];
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.pathname.endsWith("/warmup_campaigns"))return Response.json([c]);
    if(url.pathname.endsWith("/warmup_record")){
      writes.push(JSON.parse(String(init?.body)));
      return Response.json("ok");
    }
    if(url.hostname==="kauth.kakao.com")return Response.json({access_token:"local"});
    if(url.hostname==="kapi.kakao.com")return Response.json({id:123,kakao_account:{name:"테스트",phone_number:"+82 10-0000-0000"}});
    throw Error("unexpected endpoint");
  });
  const path=origin+"/api/public/warmup/test/";
  const enter=(source:string)=>POST(new NextRequest(path+"event",{method:"POST",headers:{origin:source,"content-type":"application/json"},
    body:JSON.stringify({id:crypto.randomUUID(),name:"campaign_enter",version:1,kakao_id:"fake"})}),{params:Promise.resolve({slug:c.slug,action:["event"]})});
  assert.equal((await enter("https://other.invalid")).status,403);
  const first=await enter(origin);
  assert.equal(first.status,200);
  assert.equal(writes[0].p_profile,null);
  const cookie=first.headers.get("set-cookie")!.split(";")[0];
  assert.equal(visitor(new NextRequest(path,{headers:{cookie:cookie+"x"}}),c),null);
  const block=published.days[6].blocks.find(b=>b.type==="login")!.id;
  const login=await POST(new NextRequest(path+"login?day=1&version=1",{method:"POST",headers:{cookie,origin,"content-type":"application/x-www-form-urlencoded"},
    body:"block="+block}),{params:Promise.resolve({slug:c.slug,action:["login"]})});
  assert.equal(login.status,303);
  const state=new URL(login.headers.get("location")!).searchParams.get("state");
  const finish=(value:string)=>callback(new NextRequest(origin+"/api/kakao/callback?code=test&state="+value,
    {headers:{cookie:login.headers.get("set-cookie")!.split(";")[0]}}));
  assert.equal((await finish("warmup.fake")).status,400);
  assert.equal((await finish(state!)).headers.get("location"),origin+"/challenge/test/day/1?login=complete");
  assert.deepEqual(writes.map(x=>x.p_event.name),["campaign_enter","login_click","login_complete"]);
  assert.equal(writes[2].p_visitor,writes[0].p_visitor);
  assert.equal(writes[2].p_profile?.id,"123");
  assert.equal(writes[2].p_profile?.phone,"01000000000");
});
