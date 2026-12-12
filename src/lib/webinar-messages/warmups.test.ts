import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { defaultWarmupBody, warmupDate, warmupDays, warmupLabel } from "./warmups";

test("무료 웨비나의 한국 날짜에서 D-5일부터 당일까지 계산한다", () => {
  assert.deepEqual(warmupDays.map(day => warmupDate("2026-12-31T15:30:00Z", day)), [
    "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01",
  ]);
  assert.equal(warmupLabel(0), "D-Day");
  assert.equal(warmupDate(null, 5), "");
});

test("예열 기본 문구는 선택 일자와 한국 웨비나 일정을 반영한다", () => {
  const startsAt = "2026-12-14T10:30:00Z";
  const text = defaultWarmupBody(startsAt, 3);
  assert.ok(text.startsWith("[D-3]숏폼 대행 3개월 만에 월 5,000"));
  assert.ok(text.includes("12월 14일(월) 저녁 7시 30분 라이브에서"));
  assert.ok(text.includes("12월 14일(월) 저녁 7:30"));
  assert.ok(text.endsWith("D-3, 다음 주 월요일 저녁은 꼭 비워두세요"));
  assert.equal(text.split("✅").length - 1, 4);
  assert.ok(defaultWarmupBody(startsAt, 0).endsWith("D-Day, 오늘 저녁은 꼭 비워두세요"));
  assert.ok(defaultWarmupBody(null, 2).includes("[웨비나 날짜와 시간]"));
});

test("강의와 일자별 이미지를 문구와 함께 저장하고 강의 삭제 시 정리한다", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create table courses(id uuid primary key)");
    await db.exec(await readFile("supabase/migrations/20261212022636_webinar_chat_warmups.sql", "utf8"));
    const first = "00000000-0000-4000-8000-000000000001";
    const second = "00000000-0000-4000-8000-000000000002";
    await db.query("insert into courses values ($1), ($2)", [first, second]);
    await db.exec("set role service_role");
    await db.query("insert into webinar_chat_warmups(course_id,days_before,body,image_webp) values ($1,5,'첫날',decode('01','hex')), ($1,0,'당일',null), ($2,5,'다른 강의',null)", [first, second]);
    await db.exec("reset role");
    await db.exec(await readFile("supabase/migrations/20261212024134_webinar_warmup_image_slots.sql", "utf8"));
    await db.exec("set role service_role");
    const flags = "has_image,has_image_2,has_image_3";
    const row = " where course_id=$1 and days_before=5";
    assert.deepEqual((await db.query(`select body,${flags} from webinar_chat_warmups${row}`, [first])).rows, [
      { body: "첫날", has_image: true, has_image_2: false, has_image_3: false },
    ]);
    await db.query("update webinar_chat_warmups set image_webp_2=decode('02','hex'),image_webp_3=decode('03','hex')" + row, [first]);
    assert.deepEqual((await db.query("update webinar_chat_warmups set image_webp_2=null" + row + " returning " + flags, [first])).rows, [
      { has_image: true, has_image_2: false, has_image_3: true },
    ]);
    const edit = "update webinar_chat_warmups set body='변경', revision=revision+1 where course_id=$1 and days_before=5 and revision=1 returning has_image";
    assert.deepEqual((await db.query(edit, [first])).rows, [{ has_image: true }]);
    assert.equal((await db.query(edit, [first])).rows.length, 0);
    assert.deepEqual((await db.query("update webinar_chat_warmups set image_webp=null where course_id=$1 and days_before=5 returning has_image", [first])).rows, [{ has_image: false }]);
    await assert.rejects(db.query("insert into webinar_chat_warmups(course_id,days_before) values ($1,6)", [first]), /check constraint/);
    await db.exec("reset role; set role authenticated");
    await assert.rejects(db.query("select * from webinar_chat_warmups"), /permission denied/);
    await db.exec("reset role");
    await db.query("delete from courses where id=$1", [first]);
    assert.deepEqual((await db.query("select body from webinar_chat_warmups")).rows, [{ body: "다른 강의" }]);
  } finally { await db.close(); }
});
