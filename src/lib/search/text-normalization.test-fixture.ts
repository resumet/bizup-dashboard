import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

function samples(): (string | null)[] {
  const space = [" ", "\t", "\n", "\r", "\v", "\f", "\u0085", "\u00A0", "\u1680", "\u2003", "\u2028", "\u2029", "\u202F", "\u205F", "\u3000"];
  const controls = ["\u0001", "\u0008", "\u001c", "\u001f", "\u007f", "\u00ad", "\u200b", "\u200c", "\u200d", "\ufeff"];
  const unicode = ["가", "한글", "한글".normalize("NFD"), "ＡＢＣ１２", "e\u0301", "Å", "Ω", "İ", "I\u0307", "ı", "Straße", "ß", "ΟΣ", "ΟΣΑ", "AΣ\u0301", "𐐀", "ﬃ", "ﷺ", "中文", "👩‍💻"];
  const markup = ["<", ">", "<tag\nname>", "</B>", "<a href='https://sample.invalid'>", "<unclosed", "<a>b</a>", "&lt;표&gt;",
    "http://", "HTTP://a.invalid/x", "hTtPs://a.invalid/b", "www.", "WWW.SAMPLE.invalid/…", "xWwW.site.invalid/y",
    "wwwX", "http:/a", 'www.x"visible', "www.x'visible", "https://a.invalid<b>next", "ｈｔｔｐｓ：／／example.invalid"];
  const atoms = [...space,...controls,...unicode,...markup,"맨앞","AbC","012%_"];
  const hangulBoundaries = ["한글\n","\n한글","가\r\n힣","가힣","힣힣","\uABFF가","힣\uD7A4"];
  const examples = [null,"",...atoms,...hangulBoundaries,...space.map(ch=>"A"+ch+ch+"B"),...controls.map(ch=>"가"+ch+"가")];
  // A fixed stream reproduces cross-boundary combinations of markup, Unicode and separators.
  let seed = 0x613dce2;
  for (let n=0;n<768;n++) {
    let input = "";
    for (let i=0;i<2+n%8;i++) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      input += atoms[seed%atoms.length];
    }
    examples.push(input);
  }
  return examples;
}

export async function testTextNormalization(db: PGlite) {
  const values = samples();
  async function projection() {
    return (await db.query<{pos:number;compact:string;plain:string}>(
      "select pos::int, search_private.compact(v) compact, search_private.plain(v) plain from unnest($1::text[]) with ordinality t(v,pos) order by pos",
      [values])).rows;
  }
  const [ws,actor,course,job,pupil,phrase,note] = Array.from({length:7},()=>crypto.randomUUID());
  await db.query("insert into workspaces values($1,false)",[ws]);
  await db.query("insert into auth.users(id) values($1)",[actor]);
  await db.query("insert into workspace_members values($1,$2,'viewer')",[ws,actor]);
  await db.query("insert into courses(id,workspace_id,name,instructor_name) values($1,$2,'합성수업','합성강사')",[course,ws]);
  const name = "합성　ＡＣ"+"각".normalize("NFD");
  await db.query("insert into course_free_students(course_id,rows) values($1,$2)",[course,JSON.stringify([{username:name}])]);
  await db.query("insert into course_jobs values($1,$2,'명단',true,$3,1)",[job,ws,course]);
  await db.query("insert into job_enrollments(id,job_id,normalized_values,normalized_phone,version) values($1,$2,$3,'',1)",
    [pupil,job,{studentName:name}]);
  await db.query("insert into workspace_notes values($1,$2,'업무노트','문구 <b>합성ＡＣ각</b> HTTPS://source.invalid/private-work')",[note,ws]);
  await db.query("insert into course_phrase_templates(id,workspace_id,title,body) values($1,$2,'문구 표본',$3)",
    [phrase,ws,"<p>합성　ＡＣ각</p> WWW.source.invalid/private-work"]);
  type Result = {keywords:SearchHit[];operations:SearchHit[]};
  async function search(q:string,type:string[] | null,limit=20):Promise<Result> {
    return db.transaction(async tx=>{
      await tx.exec("set local role service_role");
      const keywords = await tx.query<SearchHit>("select * from public.search_dashboard_keywords($1,$2,$3,$4,$5)",[actor,ws,q,type,limit]);
      const operations = await tx.query<SearchHit>("select * from search_private.operational_hits($1,$2,$3,$4)",[ws,q,type,limit]);
      return {keywords:keywords.rows,operations:operations.rows};
    });
  }
  const queries: [string,string[] | null,number][] = [
    ["합성AC각",null,20],["합성　ＡＣ각",["student"],20],["합성",null,1],["합성",["student","document"],20],
    ["ＡＣ",["document"],20],["private-work",null,20],["missing",null,20],
  ];
  const before = await projection();
  const hits:Result[] = [];
  for (const args of queries) hits.push(await search(...args));
  assert.deepEqual(hits[1].keywords.map(hit=>hit.source_id).sort(),["enrollment:"+pupil,"free:"+course+":1"].sort());
  assert.ok(hits[0].operations.some(hit=>hit.source_id==="phrase:"+phrase));
  assert.deepEqual(hits[5],{keywords:[],operations:[]});
  await db.exec(await readFile("supabase/migrations/20261218015000_search_text_normalization.sql","utf8"));
  const after = await projection();
  assert.equal(after.length,values.length);
  for (let i=0;i<values.length;i++) assert.deepEqual(after[i],before[i],JSON.stringify(values[i]));
  for (const [i,args] of queries.entries()) assert.deepEqual(await search(...args),hits[i],args[0]);
  const students = async (q:string) => (await search(q,["student"])).keywords.map(hit=>hit.source_id).sort();
  const nextName = "수정　ＡＢﬃ";
  await db.query("update job_enrollments set normalized_values=$2 where id=$1",[pupil,{studentName:nextName}]);
  await db.query("update course_free_students set rows=$2 where course_id=$1",[course,JSON.stringify([{username:nextName}])]);
  assert.deepEqual(await students("합성ac각"),[]);
  assert.deepEqual(await students("수정 abffi"),["enrollment:"+pupil,"free:"+course+":1"].sort());
  await db.query("delete from course_free_students where course_id=$1",[course]);
  await db.query("delete from job_enrollments where id=$1",[pupil]);
  assert.deepEqual(await students("수정abffi"),[]);
}
