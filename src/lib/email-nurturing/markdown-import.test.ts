import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { importNurtureMarkdown } from "./markdown-import";
import { renderMail } from "./render";
import { stages } from "./model";

test(
  "육성 MD 9단계 변환 및 실제 메일 렌더링",
  { skip: !process.env.EMAIL_MD },
  async () => {
    const raw = await readFile(process.env.EMAIL_MD!, "utf8");
    const course = {
      id: randomUUID(),
      name: "테스트 강의",
      instructor_name: "강사",
      free_webinar_at: "2027-01-07T10:30:00Z",
    };
    const { drafts } = importNurtureMarkdown(raw, course.free_webinar_at);
    assert.deepEqual(
      drafts.map((d) => d.schedule.step),
      stages,
    );
    assert.equal(drafts[1].schedule.delayMinutes, 30);
    assert.ok(drafts[4].content.body.includes("[질문]"));
    assert.throws(() =>
      importNurtureMarkdown(
        raw.replace("d_minus_15", "d_minus_7"),
        course.free_webinar_at,
      ),
    );
    assert.throws(() => importNurtureMarkdown(raw, "2026-10-10T10:30:00Z"));
    for (const { content, schedule } of drafts) {
      assert.doesNotMatch(content.body, /\[\[|==|webinar_link/);
      const mail = await renderMail(
        content,
        course,
        { chat: "https://example.com/chat", application: "", paused: true },
        "회원",
        "https://example.com",
        schedule.step !== "welcome",
        randomUUID(),
      );
      assert.equal(
        mail.links.filter((v) => v === "https://example.com/chat").length,
        1,
      );
      if (schedule.step === "15")
        assert.ok(mail.links.some((v) => v.includes("t=308")));
    }
  },
);
test("일괄 등록은 수정 충돌 시 전부 취소되고 재등록 시 중복되지 않는다", async () => {
  const db = new PGlite();
  try {
    const id = randomUUID();
    await db.exec(`create role service_role;create role anon;create role authenticated;
 create table courses(id uuid primary key);
 insert into courses values('${id}');
 create table email_templates(id uuid primary key default gen_random_uuid(),course_id uuid,content jsonb,draft_schedule jsonb,updated_at timestamptz default now(),tested text);`);
    const dir = "supabase/migrations/";
    const migration = (await readdir(dir)).find((f) =>
      f.endsWith("_import_email_nurture_drafts.sql"),
    );
    await db.exec(await readFile(dir + migration, "utf8"));
    const save = (versions: (string | null)[], subject: string) =>
      db.query<{ v: string }>(
        "select updated_at::text v from import_email_nurture_drafts($1,$2)",
        [
          id,
          JSON.stringify(
            stages.map((step, i) => ({
              schedule: { step },
              content: { subject },
              version: versions[i] ?? null,
            })),
          ),
        ],
      );
    const versions = (await save([], "first")).rows.map((r) => r.v);
    assert.equal(versions.length, 9);
    await assert.rejects(
      save(versions.slice(0, 8), "second"),
      /draft conflict/,
    );
    assert.equal(
      (
        await db.query(
          "select * from email_templates where content->>'subject'='first'",
        )
      ).rows.length,
      9,
    );
    await save(versions, "third");
    assert.equal(
      (await db.query("select * from email_templates")).rows.length,
      9,
    );
  } finally {
    await db.close();
  }
});
