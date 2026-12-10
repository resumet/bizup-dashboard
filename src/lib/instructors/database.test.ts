import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type { ChannelFacts } from "./performance";

test("강의와 워크스페이스 범위 안에서 유입을 집계하고 연락처가 모호한 주문은 미확인으로 남긴다",async()=>{
  const db=new PGlite();
  const w="00000000-0000-4000-8000-000000000001", c="00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;create table auth.users(id uuid primary key);create table public.workspaces(id uuid primary key);
      create table courses(id uuid primary key,workspace_id uuid);create table course_free_students(course_id uuid,rows jsonb);
      create table course_orders(id text,course_id uuid,status text,payment_amount int,refund_amount int,current_amount int,rs text,ad_media text,inflow_type text,phone text,email text);
      create table course_order_imports(course_id uuid);grant select on all tables in schema public to service_role;`);
    const migration=(await readdir("supabase/migrations")).find(name=>name.endsWith("_instructor_directory.sql"))!;
    await db.exec(await readFile("supabase/migrations/"+migration,"utf8"));
    await db.query("insert into workspaces values ($1)",[w]);
    await db.query("insert into courses values($1,$2)",[c,w]);
    await db.query("insert into course_free_students values($1,$2)",[c,JSON.stringify([
      {phone:"01011112222",email:"first@example.test",inflowPath:"A",mediaChannel:"유튜브"},
      {phone:"01011112222",inflowPath:"B",mediaChannel:"유튜브"}])]);
    for (const [id,phone,email] of [["1","","FIRST@example.test"],["2","010-1111-2222",""]]) {
      await db.query("insert into course_orders values($1,$2,'결제완료',100,0,100,'','','',$3,$4)",[id,c,phone,email]);
    }
    await db.exec("set role service_role");
    const result=await db.query<{facts:ChannelFacts}>("select instructor_channel_facts($1,$2) facts",[w,c]);
    const facts=result.rows[0].facts;
    assert.equal(facts.leads.length,2);
    assert.deepEqual(facts.orders.find(o=>o.id==="1")?.lead,["A","유튜브"]);
    assert.equal(facts.orders.find(o=>o.id==="2")?.lead,null);
    assert.ok(!JSON.stringify(facts).includes("@example.test"));
    const outsideWorkspace = await db.query<{ facts: ChannelFacts | null }>("select instructor_channel_facts($1,$2) facts",[c,c]);
    assert.equal(outsideWorkspace.rows[0].facts, null);
    await db.exec("reset role; set role authenticated");
    await assert.rejects(db.query("select instructor_channel_facts($1,$2)",[w,c]),/permission denied/);
    await assert.rejects(db.query("select * from instructor_directory_profiles"),/permission denied/);
  } finally {await db.close();}
});
