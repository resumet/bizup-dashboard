import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { TestContext } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { indexSearchBatch, lookupSemanticHits } from "./embeddings-server";
import { hybridSearch } from "./hybrid";

// This fixture uses the production SQL functions with the service role. Only the
// PostgREST transport and the network embedding response are replaced locally.
function localRpcClient(db: PGlite) {
  const rpc: Record<string,{scalar?:boolean; args:string[]}> = {
    claim_search_source_v2: {args:["p_workspace","p_model","p_dimensions"]},
    search_embedding_mask_names: {scalar:true,args:["p_workspace","p_text"]},
    save_search_vectors: {scalar:true,args:["p_generation","p_model","p_dimensions","p_vectors"]},
    defer_search_source: {scalar:true,args:["p_token"]},
    search_vectors_ready: {scalar:true,args:["p_user","p_workspace","p_model","p_dimensions","p_types"]},
    match_search: {args:["p_user","p_workspace","p_model","p_dimensions","p_vector","p_types","p_limit","p_min_similarity"]},
  };
  return createClient("https://database.invalid","synthetic-service-key",{global:{fetch:async (url,init) => {
    const name = new URL(String(url)).pathname.replace("/rest/v1/rpc/","");
    const definition = rpc[name];
    assert.ok(definition,"Unexpected RPC: "+name);
    const params = JSON.parse(String(init?.body));
    assert.deepEqual(Object.keys(params).sort(),[...definition.args].sort());
    const args = definition.args.map(key => key==="p_vectors" ? JSON.stringify(params[key]) : params[key]);
    const invocation = "public."+name+"("+args.map((_,i)=>"$"+(i+1)).join(",")+")";
    const result = await db.transaction(async tx => {
      await tx.exec("set local role service_role");
      const {rows} = await tx.query<Record<string,unknown>>(definition.scalar ? "select "+invocation+" as value" : "select * from "+invocation,args);
      return definition.scalar ? rows[0].value : rows;
    });
    return Response.json(result);
  }}});
}

async function installMaskDictionary(db: PGlite) {
  // Other semantic tests do not need these keyword/address-book schema dependencies.
  await db.exec(`create table instructor_directory_profiles(workspace_id uuid,name text,instructor_key text);
    create table address_books(id uuid,workspace_id uuid);
    create table address_book_contacts(address_book_id uuid,name text);
    create table search_private.chunks(workspace_id uuid,kind text,title text);
    create function public.personnel_directory(uuid) returns jsonb language sql stable as $$ select '[]'::jsonb $$;
    grant select on instructor_directory_profiles,address_books,address_book_contacts,search_private.chunks to service_role;`);
  const load = (file: string) => readFile("supabase/migrations/"+file+".sql","utf8");
  const roster = await load("20261217211030_search_roster_destinations");
  await db.exec(roster.slice(0,roster.indexOf("create or replace function search_private.enrollment_keywords")));
  await db.exec(await load("20261217211839_search_embedding_name_mask"));
  const contacts = await load("20261217223112_search_address_book_contacts");
  const start = contacts.indexOf("create or replace function public.search_embedding_mask_names");
  assert.ok(start>=0);
  await db.exec(contacts.slice(start));
}

export async function testSemanticWorkerLookup(db: PGlite, t: TestContext) {
  await installMaskDictionary(db);
  const [workspace,reader,stranger,target,unrelated,book] = Array.from({length:6},()=>crypto.randomUUID());
  const settings = {workspace,model:"synthetic-topics",dimensions:3,apiKey:"synthetic-key",project:"synthetic-project"};
  const env = {SEARCH_SEMANTIC_ENABLED:"true", SEARCH_EMBEDDING_MODEL:settings.model, SEARCH_EMBEDDING_DIMENSIONS:"3",
    SEARCH_EMBEDDING_WORKSPACE_ID:workspace, SEARCH_EMBEDDING_API_KEY:settings.apiKey, SEARCH_EMBEDDING_PROJECT:settings.project};
  for (const [key,value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(()=>{ if (previous===undefined) delete process.env[key]; else process.env[key]=previous; });
  }
  const secretName = "합성주소록인물";
  const privateText = secretName+" qa-worker@example.invalid 010-0000-0629 https://fixture.invalid/private-vector 입장코드 3486";
  const forbidden = /합성주소록인물|qa-worker|example\.invalid|010-0000|0629|private-vector|3486/;
  const query = "구매 취소 절차";
  const source = "청약 철회 처리 순서";
  await db.query("insert into workspaces values ($1)",[workspace]);
  await db.query("insert into workspace_members values ($1,$2,'viewer')",[workspace,reader]);
  await db.query("insert into address_books values ($1,$2)",[book,workspace]);
  await db.query("insert into address_book_contacts values ($1,$2)",[book,secretName]);
  await db.query(`insert into workspace_notes(id,workspace_id,summary,search_text,author_name) values
    ($1,$2,'청약철회 지침 qa-worker@example.invalid',$3,'합성담당'),
    ($4,$2,'장비 점검','조명 위치와 음향 배선','합성담당')`,[target,workspace,source+" "+privateText,unrelated]);
  const literal = await db.query(`select n.id from workspace_notes n cross join unnest($2::text[]) token
    where n.workspace_id=$1 and strpos(n.summary||' '||n.search_text,token)>0`,[workspace,query.split(" ")]);
  assert.deepEqual(literal.rows,[]);

  const sent: string[] = [];
  t.mock.method(globalThis,"fetch",async (input: RequestInfo | URL,init?:RequestInit) => {
    assert.equal(String(input),"https://api.openai.com/v1/embeddings");
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.model,settings.model);
    assert.equal(payload.dimensions,3);
    return Response.json({data:(payload.input as string[]).map((text,index)=>{
      sent.push(text);
      assert.doesNotMatch(text,forbidden);
      const related = text.includes(source) || text.includes(query);
      return {index,embedding:related ? [1,0,0] : [0,1,0]};
    })});
  });
  const client = localRpcClient(db);
  assert.deepEqual(await indexSearchBatch(client,settings,10),{saved:2,deferred:0,superseded:0});
  assert.ok(sent.some(text=>text.includes(source)));
  assert.ok(sent.some(text=>text.includes("음향 배선")));
  const stored = await db.query<{source_id:string; vector:string}>(`select s.source_id,v.embedding::text vector
    from search_private.semantic_vectors v join search_private.semantic_sources s using(generation)
    where s.workspace_id=$1 and v.model=$2`,[workspace,settings.model]);
  assert.deepEqual(new Map(stored.rows.map(row=>[row.source_id,row.vector])),new Map([[target,"[1,0,0]"],[unrelated,"[0,1,0]"]]));

  const lookup = (actor:string, text:string) => hybridSearch([],text,10,clean=>lookupSemanticHits(client,actor,workspace,["document"],10,clean));
  const beforeRead = sent.length;
  assert.deepEqual(await lookup(stranger,query),{results:[]});
  assert.equal(sent.length,beforeRead);
  const match = await lookup(reader,query+" "+privateText);
  assert.equal(match.degraded,undefined);
  assert.deepEqual(match.results.map(hit=>[hit.source_id,hit.url,hit.score]),[["note:"+target+":0","/services/tools/notes/"+target,90]]);
  assert.ok(match.results[0].title.includes("청약철회 지침"));
  assert.doesNotMatch(JSON.stringify(match.results),forbidden);
  assert.equal(sent.length,beforeRead+1);
  assert.ok(sent.at(-1)?.includes(query));
  await db.query("delete from workspace_members where user_id=$1 and workspace_id=$2",[reader,workspace]);
  assert.deepEqual(await lookup(reader,query),{results:[]});
  assert.equal(sent.length,beforeRead+1);
  await db.query("insert into workspace_members values ($1,$2,'viewer')",[workspace,reader]);
  await db.query("delete from workspace_notes where id=$1",[target]);
  assert.deepEqual(await lookup(reader,query),{results:[]});
  assert.equal(sent.length,beforeRead+2); // The unrelated document remains indexed.
}
