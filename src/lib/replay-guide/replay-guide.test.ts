import assert from "node:assert/strict";
import test from "node:test";
import { guideSchema, initialGuide } from "./model";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("안내문은 강의명과 일곱 섹션으로 시작하고 위험한 링크와 중복 섹션을 거부한다", () => {
  const guide = initialGuide("테스트 강의");
  assert.deepEqual(guideSchema.parse(guide), guide);
  assert.equal(guide.sections.length, 7);
  assert.ok(guide.sections[2].body.includes("테스트 강의"));
  assert.equal(guideSchema.safeParse({ ...guide, sections: [guide.sections[0], guide.sections[0]] }).success, false);
  guide.sections[1].link = "javascript:alert(1)";
  assert.equal(guideSchema.safeParse(guide).success, false);
});

test("기존 FAQ 템플릿은 첫 질문으로 읽고 사용자 본문과 자료는 보존한다", () => {
  const legacy = {
    id: "step-7", heading: "자주 묻는 질문", body: "강의목차와 자료 탭이 보이지 않아요.\n화면을 아래로 스크롤하거나 브라우저의 화면 배율을 줄여 주세요.",
    note: "메모", link: "https://example.org/guide", images: ["https://example.org/help.webp"],
  };
  const read = (body: string) => guideSchema.parse({ title: "안내", sections: [{ ...legacy, body }] }).sections[0];
  const faq = read(legacy.body);
  assert.equal(faq.body, "");
  assert.equal(faq.questions?.[0].heading + "\n" + faq.questions?.[0].body, legacy.body);
  assert.deepEqual(faq.images, legacy.images);
  assert.equal(faq.note, legacy.note);
  assert.equal(faq.link, legacy.link);
  assert.deepEqual(read("직접 작성한 첫 줄\n둘째 줄"), { ...legacy, body: "직접 작성한 첫 줄\n둘째 줄", questions: [] });
});

test("여러 질문의 독립된 이미지와 링크가 저장되며 잘못된 주소와 중복 질문 ID는 거부한다", () => {
  const guide = initialGuide("테스트");
  const faq = guide.sections.at(-1)!;
  const q = { id: "second", heading: "두 번째 질문", body: "답변", images: ["https://example.org/2.webp"], link: "https://example.org/2" };
  faq.questions!.push(q);
  assert.deepEqual(guideSchema.parse(JSON.parse(JSON.stringify(guide))), guide);
  for (const patch of [{ link: "javascript:alert(1)" }, { images: ["file:///tmp/example"] }, { id: faq.questions![0].id }]) {
    faq.questions![1] = { ...q, ...patch };
    assert.equal(guideSchema.safeParse(guide).success, false);
  }
});

test("기존 안내문 주소를 이관하고 공개·삭제 시 원본만 갱신한다", async () => {
  const db = new PGlite();
  const course = "00000000-0000-4000-8000-000000000001";
  const token = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create table courses(id uuid primary key, free_gift_link text not null default '', updated_at timestamptz); grant select, update on courses to authenticated, service_role;");
    await db.exec(await readFile("supabase/migrations/20261126074242_course_replay_guides.sql", "utf8"));
    await db.query("insert into courses(id) values ($1)", [course]);
    await db.query("insert into course_replay_guides(course_id, token, revision, draft, published, short_url) values ($1,$2,1,'{}','{}','https://example.org/old')", [course, token]);
    await db.exec(await readFile("supabase/migrations/20261203052946_course_replay_guide_links.sql", "utf8"));
    const links = async () => (await db.query("select replay_guide_link, replay_guide_short_link from courses")).rows[0];
    assert.deepEqual(await links(), { replay_guide_link: `https://bizup-dashboard.vercel.app/public/replay-guide/${token}`, replay_guide_short_link: "https://example.org/old" });
    await db.exec("set role authenticated");
    await assert.rejects(db.exec("update courses set free_gift_link='manual'"), /READ_ONLY_LINK/);
    await assert.rejects(db.exec("update courses set replay_guide_link='manual'"), /READ_ONLY_LINK/);
    await db.exec("update courses set replay_guide_short_link='https://example.org/manual'; reset role; set role service_role;");
    await db.exec("update course_replay_guides set published=null; update course_replay_guides set draft='{}'");
    assert.deepEqual(await links(), { replay_guide_link: "", replay_guide_short_link: "https://example.org/manual" });
    await db.exec("update course_replay_guides set published='{}', public_origin='https://example.org', public_enabled=true; update course_replay_guides set public_enabled=false");
    assert.deepEqual(await links(), { replay_guide_link: `https://example.org/public/replay-guide/${token}`, replay_guide_short_link: "https://example.org/manual" });
  } finally { await db.close(); }
});
