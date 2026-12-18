import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import type { SearchHit as CurrentHit } from "./model";

type SearchHit = Omit<CurrentHit,"source_type"> & {source_type:CurrentHit["source_type"] | "ad"};

const id=(n:number)=>"91000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ws=id(1), remoteWs=id(2), user=id(3), other=id(4), course=id(5), remoteCourse=id(6);
const local=id(10),external=id(11),noProject=id(12),foreign=id(13),wrongProject=id(14),wrongScope=id(15);
const localChannel=id(20),externalChannel=id(21);
const privateUrl="https://example.invalid/private-ad-source";

export async function testDailyAdSearch(db:PGlite) {
  await db.exec(`create table ad_performance_dashboards(id uuid primary key,workspace_id uuid,course_id uuid,service_scope text,
    start_date date,end_date date,total_budget numeric,applicant_list_url text);
    create table ad_performance_dashboard_metrics(dashboard_id uuid references ad_performance_dashboards on delete cascade,metric_date date,
      google_impressions int default 0, meta_impressions int default 0,google_clicks int default 0,meta_clicks int default 0,
      google_ad_leads int default 0,meta_ad_leads int default 0,google_spend numeric default 0,meta_spend numeric default 0,
      google_landing_leads int default 0,meta_landing_leads int default 0,admin_cumulative_leads int default 0,chat_room_members int,
      primary key(dashboard_id,metric_date));
    create table ad_performance_organic_channels(id uuid primary key,dashboard_id uuid references ad_performance_dashboards on delete cascade,name text,sort_order int default 0);
    create table ad_performance_organic_metric_values(dashboard_id uuid,channel_id uuid,metric_date date,lead_count int);
    create table external_marketing_projects(dashboard_id uuid primary key,workspace_id uuid,course_name text,instructor_name text,cohort text,
      landing_pages jsonb,creative_drive_url text,intake_token text);
    grant select on ad_performance_dashboards,ad_performance_dashboard_metrics,ad_performance_organic_channels,ad_performance_organic_metric_values,
      external_marketing_projects to service_role;`);
  await db.exec(await readFile("supabase/migrations/20261217224414_search_daily_ad_performance.sql","utf8"));
  const [dates]=(await db.query<{yesterday:string;today:string;older:string}>(`select (d-1)::text yesterday,d::text today,(d-3)::text older
    from (select (now() at time zone 'Asia/Seoul')::date d) k`)).rows;
  const {yesterday,today,older}=dates;
  await db.query("insert into workspaces(id) values ($1),($2)",[ws,remoteWs]);
  await db.query("insert into auth.users(id) values ($1),($2)",[user,other]);
  await db.query("insert into workspace_members values ($1,$2,'operator'),($3,$4,'viewer')",[ws,user,remoteWs,other]);
  await db.query("insert into courses(id,workspace_id,name,instructor_name,cohort) values ($1,$2,'광고집행표본','매체강사','1'),($3,$4,'타사강의','별도강사','1')",
    [course,ws,remoteCourse,remoteWs]);
  for (const [dashboard,workspace,linked,scope] of [[local,ws,course,"bizup"],[external,ws,null,"external_marketing"],
    [noProject,ws,null,"external_marketing"],[wrongProject,ws,null,"external_marketing"],[wrongScope,ws,course,"invalid"],
    [foreign,remoteWs,remoteCourse,"bizup"]]) {
    await db.query("insert into ad_performance_dashboards(id,workspace_id,course_id,service_scope,applicant_list_url) values ($1,$2,$3,$4,$5)",[dashboard,workspace,linked,scope,privateUrl]);
    await db.query(`insert into ad_performance_dashboard_metrics(dashboard_id,metric_date,google_spend,meta_spend,google_impressions,meta_impressions,
      google_clicks,meta_clicks,google_ad_leads,meta_ad_leads,google_landing_leads,meta_landing_leads) values ($1,$2,1234567,7654321,45678,56789,3456,4567,123,234,12,23)`,
      [dashboard,yesterday]);
  }
  for (const [dashboard,team] of [[external,ws],[wrongProject,remoteWs]]) {
    await db.query("insert into external_marketing_projects values ($1,$2,'대행표본강의','외부강사','2',$3,$4,'private-ad-token')",
      [dashboard,team,[{url:privateUrl}],privateUrl]);
  }
  await db.query("insert into ad_performance_dashboard_metrics(dashboard_id,metric_date,google_spend) values ($1,$2,9998765)",[local,today]);
  await db.query("insert into ad_performance_organic_channels(id,dashboard_id,name) values ($1,$2,'자체채널표본'),($3,$4,'외부채널표본')",
    [localChannel,local,externalChannel,external]);
  await db.query("insert into ad_performance_organic_metric_values values ($1,$2,$3,46),($4,$5,$3,57),($1,$2,$6,487),($1,$5,$3,899)",
    [local,localChannel,yesterday,external,externalChannel,older]);
  await compareAdPlans(db,yesterday);
  const run=(q:string,types:string[]|null=["ad"],actor=user,team=ws)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
      "select public.run_dashboard_search($1,$2,$3,$4,100,'[]') reply",[actor,team,q,types])).rows[0].reply;
  });
  const hits=async(q:string,types:string[]|null=["ad"],actor=user,team=ws)=>{
    const reply=await run(q,types,actor,team);
    assert.equal(reply.status,200);
    assert.doesNotMatch(JSON.stringify(reply.results),/https?:\/\/|private-ad-source|private-ad-token|example\.invalid/);
    return (reply.results??[]).filter(h=>h.source_type==="ad");
  };
  const expected=(d:string,medium:string)=>"ad:"+d+":"+yesterday+":"+medium;
  const all=await hits(yesterday);
  assert.deepEqual(all.map(h=>h.source_id).sort(),
    [[local,"google"],[local,"meta"],[local,localChannel],[external,"google"],[external,"meta"],[external,externalChannel]].map(([d,medium])=>expected(d,medium)).sort());
  for (const h of all) {
    const [,d,,medium]=h.source_id.split(":");
    const path=d===local?"/services/ad-performance/"+d+"?":"/services/external-marketing/"+d+"?tab=performance&";
    assert.equal(h.url,path+"metricDate="+yesterday+"&medium="+medium);
    const scope=d===local?"내부 광고":"외부 광고";
    const values=medium==="google"?"광고비 1,234,567원 · 랜딩 DB 12명":medium==="meta"?"광고비 7,654,321원 · 랜딩 DB 23명":
      "오가닉 DB "+(d===local?46:57)+"명";
    assert.equal(h.snippet,scope+" · "+values);
  }
  for (const q of ["1,234,567원","1234567","1,234,567"]) {
    assert.deepEqual((await hits(q)).map(h=>h.source_id).sort(),[expected(local,"google"),expected(external,"google")].sort(),q);
  }
  assert.deepEqual((await hits("광고집행표본 메타")).map(h=>h.source_id),[expected(local,"meta")]);
  assert.deepEqual((await hits("대행표본강의 구글")).map(h=>h.source_id),[expected(external,"google")]);
  assert.deepEqual((await hits("자체채널표본",null)).map(h=>h.source_id),[expected(local,localChannel)]);
  assert.deepEqual((await hits("외부채널표본")).map(h=>h.source_id),[expected(external,externalChannel)]);
  for (const q of [today,older,"9,998,765원","private-ad-source","private-ad-token"]) assert.deepEqual(await hits(q),[],q);
  assert.deepEqual(await hits(yesterday,["course_info","document"]),[]);
  assert.equal((await run(yesterday,null,other,ws)).status,403);
  assert.deepEqual((await hits(yesterday,null,other,remoteWs)).map(h=>h.source_id).sort(),[expected(foreign,"google"),expected(foreign,"meta")].sort());
  const december="2021-12-05";
  await db.query(`insert into ad_performance_dashboard_metrics(dashboard_id,metric_date,google_spend,meta_spend,
    google_impressions,meta_impressions,google_landing_leads,meta_landing_leads) values ($1,$2,1000,11000,1000,11000,1000,11000)`,[local,december]);
  const decemberId=(medium:string)=>"ad:"+local+":"+december+":"+medium;
  for (const unit of ["원","명","회"]) {
    assert.deepEqual((await hits("1,000"+unit)).map(h=>h.source_id),[decemberId("google")],unit);
    assert.deepEqual((await hits("11,000"+unit)).map(h=>h.source_id),[decemberId("meta")],unit);
  }
  for (const date of ["12월 5일","12/5","2021.12.05"]) {
    assert.deepEqual((await hits(date)).filter(h=>h.source_id.includes(december)).map(h=>h.source_id).sort(),[decemberId("google"),decemberId("meta")].sort(),date);
  }
  await db.query("update ad_performance_dashboard_metrics set google_spend=3332456 where dashboard_id=$1 and metric_date=$2",[local,yesterday]);
  assert.deepEqual((await hits("1,234,567원")).map(h=>h.source_id),[expected(external,"google")]);
  assert.deepEqual((await hits("3,332,456원")).map(h=>h.source_id),[expected(local,"google")]);
  await db.query("delete from ad_performance_dashboard_metrics where dashboard_id=$1 and metric_date=$2",[local,yesterday]);
  assert.deepEqual(await hits("자체채널표본"),[]);
  await db.query("delete from external_marketing_projects where dashboard_id=$1",[external]);
  assert.deepEqual(await hits(yesterday),[]);
  await db.query("delete from workspace_members where user_id=$1",[user]);
  assert.equal((await run(yesterday)).status,403);
}

async function compareAdPlans(db:PGlite,day:string) {
  const migration=await readFile("supabase/migrations/20261217225139_search_daily_ad_query_plan.sql","utf8");
  type Case={q:string;types:string[]|null;scope?:string;actor?:string;limit?:number};
  const formatted=day.split("-");
  const month=Number(formatted[1]), date=Number(formatted[2]);
  const title="기획표본".repeat(31)+"끝이름";
  const scenarios:Case[]=[
    {q:day,types:null},{q:day,types:["ad"]},{q:day,types:["course_info","ad"]},
    {q:day,types:[]},{q:day,types:["document"]},{q:day,types:null,limit:1},
    {q:"광고집행표본",types:null},{q:"광고집행표본",types:["ad","course"]},
    ...["1,234,567원","1,234,567","1234567","23명","4567회","1원","12명","1명","Google","META","메","광고",
      "메타 메타","광고집행표본 메타","매체강사 구글 1,234,567원","구글 광고비","구글Google광고비","234명랜딩",
      day.replaceAll("-","."),month+"/"+date,month+"월 "+date+"일","1기"+day,
      "%","_","%_","없음%","끝이름","기획표본".repeat(20),"마지막장식","HTML표본","사전표본꼬리",
      "secret.url","hiddenpayload","외부마케팅대행", "가", "    ", ""].map(q=>({q,types:["ad"]})),
    {q:day,types:["ad"],scope:remoteWs,actor:other},{q:day,types:null,scope:ws,actor:other},
  ];
  await db.transaction(async tx=>{
    await tx.exec("savepoint comparison_fixture");
    // Repeated labels, stripped markup/URLs, wildcard characters, and no-metric channels.
    const special=id(25);
    await tx.query("insert into ad_performance_organic_channels(id,dashboard_id,name) values ($1,$2,$3)",
      [special,local,title+" <b>마지막장식</b> HTML표본 사전표본 <i></i> 꼬리 %_ https://secret.url/hiddenpayload"]);
    await tx.query("insert into ad_performance_organic_metric_values values ($1,$2,$3,23)",[local,special,day]);
    await tx.exec("analyze public.ad_performance_dashboard_metrics; analyze public.ad_performance_dashboards; analyze public.ad_performance_organic_metric_values");
    async function snapshot() {
      await tx.exec("reset role; delete from search_private.request_windows; set local role service_role");
      const rows=[];
      for (const s of scenarios) {
        const params=[s.scope??ws,s.q,s.limit??100];
        const helper=await tx.query<SearchHit>("select * from search_private.daily_ad_hits($1,$2,$3)",params);
        const response=(await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,$5,'[]') reply",[s.actor??user,s.scope??ws,s.q,s.types,s.limit??100])).rows[0].reply;
        rows.push({helper:helper.rows,response});
      }
      await tx.exec("reset role");
      return rows;
    }
    const prior=await snapshot();
    assert.equal(prior.at(-1)?.response.status,403);
    assert.equal(prior[0].helper.length,7);
    assert.equal(prior[3].response.results?.length,0);
    for (const q of ["1,234,567원","23명","4567회","메타 메타","끝이름","마지막장식","HTML표본","%","_"]) {
      const i=scenarios.findIndex(s=>s.q===q);
      assert.ok(prior[i].helper.length>0,q);
    }
    await tx.exec(migration);
    const next=await snapshot();
    for (const [i,s] of scenarios.entries()) assert.deepEqual(next[i],prior[i],JSON.stringify(s));
    for (const role of ["anon","authenticated"]) {
      const {rows}=await tx.query<{priv:boolean}>("select has_function_privilege($1,'search_private.daily_ad_hits(uuid,text,integer)','execute') priv",[role]);
      assert.equal(rows[0].priv,false);
    }
    await tx.exec("rollback to savepoint comparison_fixture");
  });
  // The remainder of the lifecycle checks run against the production version.
  await db.exec(migration);
}
