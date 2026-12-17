import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";
import { prepareEmbeddingText } from "./privacy";

const id=(n:number)=>"93000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ws=id(1), remote=id(2), user=id(3), other=id(4), firstBook=id(5), secondBook=id(6), foreignBook=id(7);
const c1=id(10), c2=id(11), foreign=id(12), symbol=id(13), name="가상 연락처표본";
const phone="010-0000-3721", email="qa-contact-fixture@example.invalid";
const link=(book:string,contact:string)=>"/services/address-books/"+book+"?contact="+contact;

export async function testAddressBookSearch(db:PGlite) {
  await db.exec(`
    create table public.address_books(id uuid primary key,workspace_id uuid not null,name text not null,created_by uuid not null);
    create table public.address_book_contacts(id uuid primary key,address_book_id uuid not null references public.address_books(id) on delete cascade,
      normalized_phone text not null,name text,email text,unique(address_book_id,normalized_phone));
    grant select on public.address_books,public.address_book_contacts to service_role;
    grant select on public.address_books to authenticated;
    grant select,insert,update on public.address_book_contacts to authenticated;
    alter table public.address_books enable row level security;
    alter table public.address_book_contacts enable row level security;
    create function public.fixture_address_book_member(ws uuid) returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from public.workspace_members where workspace_id=ws and user_id=current_setting('request.jwt.claim.sub',true)::uuid)
    $$;
    create policy books_for_members on public.address_books for select to authenticated using (public.fixture_address_book_member(workspace_id));
    create policy contacts_for_members on public.address_book_contacts to authenticated
      using (exists(select from public.address_books b where b.id=address_book_id and public.fixture_address_book_member(b.workspace_id)))
      with check (exists(select from public.address_books b where b.id=address_book_id and public.fixture_address_book_member(b.workspace_id)));
  `);
  await db.query("insert into workspaces(id) values ($1),($2)",[ws,remote]);
  await db.query("insert into auth.users(id) values ($1),($2)",[user,other]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[ws,user,remote,other]);
  await db.query("insert into address_books values ($1,$2,'첫 주소록',$3),($4,$2,'후속 주소록',$3),($5,$6,'별도 주소록',$3)",
    [firstBook,ws,other,secondBook,foreignBook,remote]);
  await db.query("insert into address_book_contacts values ($1,$2,$3,$4,$5),($6,$7,'01000003722',$4,null),($8,$9,'01000003721','별도연락처표본',$5)",
    [c1,firstBook,"01000003721",name,email,c2,secondBook,foreign,foreignBook]);
  await db.exec(await readFile("supabase/migrations/20261217223112_search_address_book_contacts.sql","utf8"));
  const memberWrite = async (statement:string,args:string[])=>db.transaction(async tx=>{
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
    return (await tx.query(statement,args)).rows;
  });
  assert.deepEqual(await memberWrite("insert into address_book_contacts values ($1,$2,'01000003723','수정 전',null) returning id",[symbol,firstBook]),[{id:symbol}]);
  assert.deepEqual(await memberWrite("update address_book_contacts set name='특수%문자_표본' where id=$1 returning id",[symbol]),[{id:symbol}]);
  assert.deepEqual(await memberWrite("update address_book_contacts set name='권한없는 수정' where id=$1 returning id",[foreign]),[]);
  await assert.rejects(memberWrite("insert into address_book_contacts values ($1,$2,'01000003799','거부표본',null)",[id(31),foreignBook]),
    (e:{code?:string})=>e.code==="42501");
  const query = (q:string,types:string[]|null=["contact"],actor=user,team=ws,limit=20) => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
      "select public.run_dashboard_search($1,$2,$3,$4,$5,'[]') reply",[actor,team,q,types,limit])).rows[0].reply;
  });
  const hits = async(q:string,types:string[]|null=["contact"],person=user,team=ws,limit=20)=>{
    const reply=await query(q,types,person,team,limit);
    assert.equal(reply.status,200);
    const result=reply.results??[];
    assert.doesNotMatch(JSON.stringify(result),/010-?0000|qa-contact-fixture|qa-new-fixture|example\.invalid/);
    return result.filter(h=>h.source_type==="contact");
  };
  const mask=(text:string|null,team=ws)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{names:string[]}>("select public.search_embedding_mask_names($1,$2) names",[team,text])).rows[0].names;
  });
  const duplicateUrls=[link(firstBook,c1),link(secondBook,c2)].sort();
  for (const q of [name,"가상연락처표본","연락처표","락","락처"]) assert.deepEqual((await hits(q)).map(h=>h.url).sort(),duplicateUrls,q);
  for (const q of [phone,"01000003721","3721",email.toUpperCase()]) assert.deepEqual((await hits(q)).map(h=>[h.source_id,h.url]),[["contact:"+c1,link(firstBook,c1)]],q);
  for (const q of ["%","_","문자_"]) assert.deepEqual((await hits(q)).map(h=>h.source_id),["contact:"+symbol],q);
  assert.deepEqual((await hits(name,null)).map(h=>h.url).sort(),duplicateUrls);
  assert.deepEqual((await hits(name,["document","contact"])).map(h=>h.url).sort(),duplicateUrls);
  assert.equal((await hits(name,["contact"],user,ws,1)).length,1);
  assert.deepEqual(await hits(name,["student","teacher","document"]),[]);
  assert.deepEqual((await hits("3721",null,other,remote)).map(h=>h.url),[link(foreignBook,foreign)]);
  assert.equal((await query(name,["contact"],other,ws)).status,403);
  assert.equal((await query(name,null,user,remote)).status,403);
  for (const role of ["anon","authenticated"]) {
    const {rows}=await db.query<{allowed:boolean}>(
      "select has_function_privilege($1,'search_private.contact_hits(uuid,text,integer)','execute') allowed",[role]);
    assert.equal(rows[0].allowed,false);
  }
  const names=await mask("가상연락처표본 업무 검색");
  assert.ok(names.includes(name));
  assert.doesNotMatch(prepareEmbeddingText(name+" 업무 검색",names)??"",/가상|연락처표본/);
  assert.ok((await mask(null)).includes(name));
  assert.ok(!(await mask(null)).includes("별도연락처표본"));
  await db.query("update address_book_contacts set name='개정연락표본',normalized_phone='01000003729',email='qa-new-fixture@example.invalid' where id=$1",[c1]);
  for (const q of ["3721",email]) assert.deepEqual(await hits(q),[]);
  for (const q of ["개정연락","3729","qa-new-fixture@example.invalid"]) assert.deepEqual((await hits(q)).map(h=>h.source_id),["contact:"+c1]);
  await db.query("update address_book_contacts set address_book_id=$1 where id=$2",[foreignBook,c1]);
  assert.deepEqual(await hits("개정연락표본"),[]);
  assert.deepEqual((await hits("개정연락표본",["contact"],other,remote)).map(h=>h.url),[link(foreignBook,c1)]);
  assert.ok(!(await mask(null)).includes("개정연락표본"));
  assert.ok((await mask(null,remote)).includes("개정연락표본"));
  await db.query("update address_books set workspace_id=$1 where id=$2",[remote,secondBook]);
  assert.deepEqual(await hits(name),[]);
  assert.deepEqual((await hits(name,["contact"],other,remote)).map(h=>h.url),[link(secondBook,c2)]);
  assert.ok(!(await mask(null)).includes(name));
  await db.query("delete from workspace_members where workspace_id=$1 and user_id=$2",[remote,other]);
  assert.equal((await query("3729",null,other,remote)).status,403);
  await db.query("insert into workspace_members values ($1,$2,'operator')",[remote,other]);
  await db.query("delete from address_book_contacts where id=$1",[c1]);
  assert.deepEqual(await hits("3729",["contact"],other,remote),[]);
  await db.query("delete from address_books where id=$1",[secondBook]);
  assert.deepEqual(await hits(name,["contact"],other,remote),[]);
  assert.ok(!(await mask(null,remote)).includes(name));
}
