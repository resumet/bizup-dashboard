import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("랜딩 신청은 강의별로 한 번 저장되며 외부 사용자가 명단을 직접 읽을 수 없다", async () => {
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
    const content = "select image_url, additional_images, notice, published from course_ad_landings where course_id=$1";
    assert.deepEqual((await db.query(content,[course])).rows, [{image_url:"image",additional_images:[],notice:"",published:true}]);
    await db.query("update course_ad_landings set additional_images=$2,notice=$3 where course_id=$1",[course,["second","third"],"첫 줄\n둘째 줄"]);
    assert.deepEqual((await db.query(content,[course])).rows, [{image_url:"image",additional_images:["second","third"],notice:"첫 줄\n둘째 줄",published:true}]);
    await db.exec(await readFile("supabase/migrations/20261231001025_domestic_application_notifications.sql", "utf8"));
    assert.deepEqual((await db.query("select notify_alimtalk,notify_lms from course_ad_landings")).rows,
      [{ notify_alimtalk: false, notify_lms: false }]);
    for (const source of ["naver","kakao"]) {
      const inserted = await db.query("insert into course_ad_applications(course_id,variant,kakao_id,applicant_name,phone,source,medium,campaign,placement,marketing_consent,consent_version) values ($1,'domestic','123','테스트','01000000000',$2,'paid','winter','feed',false,'test') on conflict (course_id,kakao_id) do nothing returning variant",[course,source]);
      assert.deepEqual(inserted.rows, source === "naver" ? [{ variant: "domestic" }] : []);
    }
    const result = await db.query("select source, marketing_consent from course_ad_applications");
    assert.deepEqual(result.rows,[{source:"naver",marketing_consent:false}]);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from course_ad_applications"),/permission denied/);
  } finally { await db.close(); }
});
