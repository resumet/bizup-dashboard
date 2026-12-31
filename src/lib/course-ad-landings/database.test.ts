import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("공개 랜딩만 매체별로 익명 집계하며 비회원은 직접 읽거나 기록할 수 없다", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create table courses(id uuid primary key);");
    await db.exec(await readFile("supabase/migrations/20261213071813_course_ad_landings.sql","utf8"));
    const course = "17b29aa2-f89f-4813-83dd-d0f062a7bc08";
    await db.query("insert into courses values ($1)",[course]);
    await db.query("insert into course_ad_landings(course_id,variant,image_url,published) values ($1,'domestic','image',true)",[course]);
    const migration = (await readdir("supabase/migrations")).find(name => name.endsWith("_ad_landing_content.sql"));
    assert.ok(migration);
    await db.exec(await readFile("supabase/migrations/" + migration, "utf8"));
    await db.exec(await readFile("supabase/migrations/20261231073710_ad_landing_custom_title.sql","utf8"));
    const titles = "select landing_title from course_ad_landings where course_id=$1";
    assert.deepEqual((await db.query(titles,[course])).rows, [{landing_title:""}]);
    await db.query("update course_ad_landings set landing_title=$2 where course_id=$1",[course,"별도 제목"]);
    assert.deepEqual((await db.query(titles,[course])).rows, [{landing_title:"별도 제목"}]);
    const content = "select image_url, additional_images, notice, published from course_ad_landings where course_id=$1";
    assert.deepEqual((await db.query(content,[course])).rows, [{image_url:"image",additional_images:[],notice:"",published:true}]);
    await db.query("update course_ad_landings set additional_images=$2,notice=$3 where course_id=$1",[course,["second","third"],"첫 줄\n둘째 줄"]);
    assert.deepEqual((await db.query(content,[course])).rows, [{image_url:"image",additional_images:["second","third"],notice:"첫 줄\n둘째 줄",published:true}]);
    await db.exec(await readFile("supabase/migrations/20261231054342_anonymous_landing_metrics.sql","utf8"));
    for (const [source,event] of [["naver","visit"],["naver","click"],["naver","click"],["google","visit"],["kakao","bad"]]) {
      await db.query("select record_landing_metric($1,$2,$3)",[course,source,event]);
    }
    await db.exec("update course_ad_landings set published=false");
    await db.query("select record_landing_metric($1,'naver','visit')",[course]);
    assert.deepEqual((await db.query("select source,visits::int,clicks::int from course_landing_metrics")).rows,
      [{source:"naver",visits:1,clicks:2}]);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from course_landing_metrics"),/permission denied/);
    await assert.rejects(db.query("select record_landing_metric($1,'naver','visit')",[course]),/permission denied/);
  } finally { await db.close(); }
});
