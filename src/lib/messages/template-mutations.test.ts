import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

type RecordData=Record<string,string|boolean|null>;
type Write={client:string;method:string;table:string;filters:Record<string,string>;data:RecordData|null};
const first="dec00000-0000-4000-8000-000000000001", selected="dec00000-0000-4000-8000-000000000002";
const denied="dec00000-0000-4000-8000-000000000003", userId="dec00000-0000-4000-8000-000000000004";

test("다중 소속 계정이 지정한 작업공간에서만 템플릿을 등록·갱신·삭제한다",async t=>{
  const templates:RecordData[]=[{id:"common",name:"공통",workspace_id:null,is_system:true},{id:"first",name:"첫소속",workspace_id:first,is_system:false}];
  const writes:Write[]=[];
  let loggedIn=true;
  function client(kind:"session"|"admin") {
    return createClient("https://fixture.invalid",kind+"-fixture",{global:{fetch:async(input,init)=>{
      const url=new URL(input instanceof Request ? input.url : String(input));
      const table=url.pathname.split("/").at(-1)!, method=init?.method??"GET";
      const filters=Object.fromEntries([...url.searchParams].filter(([,v])=>v.startsWith("eq.")).map(([k,v])=>[k,v.slice(3)]));
      const matches=(row:RecordData)=>Object.entries(filters).every(([k,v])=>String(row[k])===v);
      if(table==="workspace_members"){
        assert.equal(kind,"session");
        const memberships=[first,selected].map(workspace_id=>({workspace_id,user_id:userId}));
        return Response.json(memberships.filter(matches).slice(0,1));
      }
      if(table==="address_book_message_jobs") return new Response(null,{headers:{"content-range":"*/0"}});
      if(method==="GET"){
        assert.equal(table,"message_templates");
        return Response.json(templates.filter(matches));
      }
      const data=init?.body ? JSON.parse(String(init.body)) as RecordData : null;
      writes.push({client:kind,table,method,filters,data});
      if(table==="audit_logs") return new Response(null,{status:201});
      assert.equal(table,"message_templates");
      if(method==="POST" && data){
        const inserted={is_system:false,...data};
        templates.push(inserted);
        return Response.json(inserted,{status:201});
      }
      const existing=templates.find(matches);
      if(method==="PATCH" && data && existing){
        Object.assign(existing,data);
        return Response.json(existing);
      }
      if(method==="DELETE"){
        if(existing) templates.splice(templates.indexOf(existing),1);
        return new Response(null,{status:204});
      }
      throw Error("Unexpected fixture operation");
    }}});
  }
  const session=client("session"), admin=client("admin");
  const load=createRequire(import.meta.url);
  for(const [spec,exports] of Object.entries({
    "../supabase/server":{createClient:async()=>session},
    "../supabase/admin":{createAdminClient:()=>admin},
    "../supabase/auth":{getAuthenticatedUser:(db:unknown)=>{assert.equal(db,session);return loggedIn?{id:userId}:null;}},
  })){
    const key=load.resolve(spec), original=load.cache[key], mock=new Module(key);
    mock.exports=exports;mock.loaded=true;load.cache[key]=mock;
    t.after(()=>{if(original)load.cache[key]=original;else delete load.cache[key];});
  }
  const {POST}=await import("../../app/api/message-templates/route");
  const {DELETE}=await import("../../app/api/message-templates/[templateId]/route");
  const post=(code:string,name:string,ws?:string)=>POST(new Request("https://fixture.invalid/api/message-templates"+(ws?"?workspace="+ws:""),{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({guide:["API 연동 가이드",name,JSON.stringify({templatecode:code,sendType:"sms",variables:{신청자:"예시"}})].join("\n")}),
  }));
  const remove=(code:string,ws:string)=>DELETE(new Request("https://fixture.invalid/api/message-templates/"+code+"?workspace="+ws,{method:"DELETE"}),
    {params:Promise.resolve({templateId:code})});
  assert.equal((await post("second","두번째소속",selected)).status,201);
  assert.deepEqual(templates.find(row=>row.id==="second")?.workspace_id,selected);
  assert.deepEqual([writes[0].client,writes[0].method,writes[0].data?.created_by],["session","POST",userId]);
  assert.equal((await post("second","이름변경",selected)).status,200);
  assert.equal(templates.find(row=>row.id==="second")?.name,"이름변경");
  assert.deepEqual([writes[1].client,writes[1].method,writes[1].filters],["session","PATCH",{id:"second",workspace_id:selected,is_system:"false"}]);
  const count=writes.length;
  assert.equal((await post("second","다른소속변경",first)).status,409);
  assert.equal((await post("first","다른소속변경",selected)).status,409);
  assert.equal((await post("common","기본변경",selected)).status,409);
  assert.equal((await post("unauthorized","미소속등록",denied)).status,403);
  assert.equal((await post("second","미소속변경",denied)).status,403);
  assert.equal((await remove("second",denied)).status,403);
  assert.equal((await remove("second",first)).status,403);
  assert.equal((await remove("common",selected)).status,400);
  assert.equal(writes.length,count);
  assert.equal(templates.find(row=>row.id==="first")?.name,"첫소속");
  assert.equal((await remove("second",selected)).status,200);
  assert.deepEqual(writes[count].filters,{id:"second",workspace_id:selected});
  assert.ok(!templates.some(row=>row.id==="second"));
  assert.ok(templates.some(row=>row.id==="common") && templates.some(row=>row.id==="first"));
  assert.equal(writes.at(-1)?.data?.workspace_id,selected);
  assert.equal((await post("default","기본소속")).status,201);
  assert.equal(templates.find(row=>row.id==="default")?.workspace_id,first);
  const beforeLogout=writes.length;
  loggedIn=false;
  assert.equal((await post("logged-out","로그인필요",selected)).status,401);
  assert.equal((await remove("first",first)).status,401);
  assert.equal(writes.length,beforeLogout);
});
