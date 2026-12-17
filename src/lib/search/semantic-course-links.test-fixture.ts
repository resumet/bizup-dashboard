import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";

const id = (n:number) => "99000000-0000-4000-8000-"+String(n).padStart(12,"0");
const team=id(1), remote=id(2), user=id(3), outsider=id(4), course=id(5), remoteCourse=id(6);
const sourceId=(col:string)=>course+":"+col;
const target = "https://example.invalid/private-course-destination?credential=marker";
const secrets = /https?:\/\/|example\.invalid|private-course-destination|credential|fixture-entry-code/;
type Save = (generation:string,vectors:number[][],model:string)=>Promise<boolean>;

async function installLinkFields(db:PGlite) {
  const columns = [
    "free_kakao_room_1_link","free_kakao_room_2_link","basic_payment_page_link","payment_link","landing_page_link",
    "communication_room_link","course_viewing_link","webinar_youtube_live_url","free_gift_link","pre_question_form_link",
    "inquiry_link","course_canva_link","course_materials_link","free_gift_folder_link","paid_kakao_room_link","free_kakao_room_1_short_link",
    "free_kakao_room_2_short_link","encore_zoom_url","paid_kakao_room_2_link","paid_kakao_room_entry_code","pre_question_responses_link",
    "paid_chat_question_form_link","paid_chat_question_responses_link","communication_room_short_link","google_landing_page_link",
    "google_landing_page_qr_link","landing_page_qr_link","free_gift_short_link","payment_guide_short_link","replay_guide_link",
    "replay_guide_short_link","google_ad_short_link","kakao_ad_short_link","naver_ad_short_link",
  ];
  await db.exec("alter table public.courses "+[...columns.map(col=>"add column "+col+" text"),"add column custom_links jsonb","add column free_webinar_at timestamptz"].join(","));
  await db.exec(`create table public.course_ad_landings(course_id uuid,variant text,published boolean);
    create table public.course_post_sales_pages(course_id uuid,public_url text,public_enabled boolean);
    grant select on public.course_ad_landings,public.course_post_sales_pages to service_role;`);
  const initial=await readFile("supabase/migrations/20261217192212_integrated_keyword_search.sql","utf8");
  const plain=initial.match(/create function search_private\.plain\(value text\)[\s\S]+?\$\$;/i);
  assert.ok(plain);
  await db.exec(plain[0]);
  const migration=await readFile("supabase/migrations/20261217210147_search_course_link_fields.sql","utf8");
  const boundary=migration.indexOf("create or replace function public.search_dashboard_keywords(");
  assert.ok(boundary>0);
  await db.exec(migration.slice(0,boundary));
}

export async function testSemanticCourseLinks(db:PGlite,save:Save) {
  await installLinkFields(db);
  await db.query("insert into workspaces values ($1),($2)",[team,remote]);
  await db.query("insert into workspace_members values ($1,$2,'operator'),($3,$4,'viewer')",[team,user,remote,outsider]);
  await db.query(`insert into courses(id,workspace_id,name,instructor_name,cohort,course_viewing_link,paid_kakao_room_entry_code)
    values ($1,$2,'라이브 강의','합성강사','1',$5,'fixture-entry-code'),($3,$4,'다른 강의','별도강사','2',$5,null)`,[course,team,remoteCourse,remote,target]);
  await db.exec(await readFile("supabase/migrations/20261217221806_search_semantic_course_links.sql","utf8"));
  const visible = async (actor=user,ws=team) => (await db.query<{generation:string;source_id:string;url:string}>(
    "select generation,source_id,url from search_private.visible_semantic_sources($1,$2,array['link']) order by source_id",[actor,ws])).rows;
  const current = async (col:string) => (await visible()).find(row=>row.source_id===sourceId(col))?.generation;
  const ready = async (types:string[]|null,actor=user,ws=team) => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{ready:boolean}>("select public.search_vectors_ready($1,$2,'links',3,$3) ready",[actor,ws,types])).rows[0].ready;
  });
  const match = async(types:string[]|null,actor=user,ws=team)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{source_type:string;source_id:string;url:string;title:string;snippet:string}>(`select source_type,source_id,url,title,snippet
      from public.match_search($1,$2,'links',3,'[1,0,0]',$3,20,0.1)`,[actor,ws,types])).rows;
  });
  const live=await current("course_viewing_link");
  assert.ok(live);
  assert.equal((await visible()).length,1);
  assert.equal(await ready(["link"]),false);
  const batch = await db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{generation:string;body:string;kind:string}>(
      "select * from public.read_search_source_batch($1,null,100) where kind='link'",[team])).rows;
  });
  assert.equal(batch.length,1);
  assert.equal(batch[0].generation,live);
  assert.match(batch[0].body,/라이브/);
  assert.doesNotMatch(JSON.stringify(batch),secrets);
  const claimed = await db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    const rows=[];
    for (let i=0;i<2;i++) rows.push(...(await tx.query<{generation:string}>("select * from public.claim_search_source_v2($1,'work-links',3)",[team])).rows);
    return rows;
  });
  assert.ok(claimed.some(row=>row.generation===live));
  assert.doesNotMatch(JSON.stringify(claimed),secrets);
  assert.equal(await save(live,[[1,0,0]],"links"),true);
  const remoteGen=(await visible(outsider,remote))[0].generation;
  assert.equal(await save(remoteGen,[[1,0,0]],"links"),true);
  assert.equal(await ready(["link"]),true);
  assert.equal(await ready(null),true);
  assert.equal(await ready(["course"]),false);
  assert.equal(await ready(["link"],outsider,team),false);
  const [hit]=await match(["link"]);
  assert.deepEqual([hit.source_type,hit.source_id,hit.url],["link",sourceId("course_viewing_link"),"/services/course-operations/"+course+"#switch-destination-youtube"]);
  assert.doesNotMatch(JSON.stringify(hit),secrets);
  assert.deepEqual(await match(null),[hit]);
  assert.deepEqual(await match(["document"]),[]);
  assert.deepEqual(await match(["link"],outsider,team),[]);
  assert.deepEqual((await match(["link"],outsider,remote)).map(h=>h.source_id),[remoteCourse+":course_viewing_link"]);
  await db.query("update courses set course_viewing_link=$1 where id=$2",[target+"-replaced",course]);
  assert.equal(await current("course_viewing_link"),live);
  assert.deepEqual(await match(["link"]),[hit]);
  await db.query("update courses set course_viewing_link=null where id=$1",[course]);
  assert.equal(await current("course_viewing_link"),undefined);
  assert.deepEqual(await match(["link"]),[]);
  assert.equal(await ready(["link"]),false);
  assert.equal(await save(live,[[1,0,0]],"links"),false);
  await db.query("update courses set webinar_youtube_live_url=$1 where id=$2",[target,course]);
  const restored=await current("course_viewing_link");
  assert.ok(restored && restored!==live);
  await db.query("insert into course_ad_landings values ($1,'google',false)",[course]);
  await db.query("insert into course_post_sales_pages values ($1,$2,false)",[course,target]);
  assert.equal((await visible()).length,1);
  await db.query("update course_ad_landings set published=true where course_id=$1",[course]);
  await db.query("update course_post_sales_pages set public_enabled=true where course_id=$1",[course]);
  const ad=await current("google_ad_link"), payment=await current("payment_guide_link");
  assert.ok(ad && payment);
  assert.equal(await save(ad,[[1,0,0]],"links"),true);
  assert.equal(await save(payment,[[1,0,0]],"links"),true);
  await db.query("update course_post_sales_pages set public_url=$1 where course_id=$2",[target+"-changed",course]);
  assert.equal(await current("payment_guide_link"),payment);
  await db.query("update course_ad_landings set published=false where course_id=$1",[course]);
  await db.query("delete from course_post_sales_pages where course_id=$1",[course]);
  assert.equal(await save(ad,[[1,0,0]],"links"),false);
  assert.equal(await save(payment,[[1,0,0]],"links"),false);
  assert.deepEqual((await visible()).map(h=>h.source_id),[sourceId("course_viewing_link")]);
  await db.query("delete from search_private.semantic_sources where generation=$1",[restored]);
  const repair=async()=> (await db.query<{restored:number;removed:number;requeued:number}>("select * from search_private.reconcile_semantic_sources()")).rows[0];
  assert.deepEqual(await repair(),{restored:1,removed:0,requeued:0});
  const reconciled=await current("course_viewing_link");
  assert.ok(reconciled && reconciled!==restored);
  assert.equal(await save(reconciled,[[1,0,0]],"links"),true);
  assert.deepEqual(await repair(),{restored:0,removed:0,requeued:0});
  await db.query("delete from courses where id=$1",[course]);
  assert.equal(await save(reconciled,[[1,0,0]],"links"),false);
  assert.deepEqual(await match(["link"]),[]);
  assert.equal((await visible(outsider,remote))[0].generation,remoteGen);
  const ties = [[id(20),null],[id(21),-1],[id(22),8],[id(23),1]] as const;
  for (const [courseId,days] of ties) {
    await db.query(`insert into courses(id,workspace_id,name,course_viewing_link,free_webinar_at)
      values ($1,$2,'라이브 동점',$3,((now() at time zone 'Asia/Seoul')::date+$4::int+time '19:30') at time zone 'Asia/Seoul')`,
      [courseId,team,target,days]);
  }
  for (const row of await visible()) assert.equal(await save(row.generation,[[1,0,0]],"links"),true);
  assert.deepEqual((await match(["link"])).map(row=>row.source_id),[id(23),id(22),id(21),id(20)].map(c=>c+":course_viewing_link"));
}
