import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { batchChannelNames, mergeBatchAppearances, resolveBatchChannel } from "./batch-appearances";
import { emptyAppearance } from "./model";

test("12개 칩을 이름·별칭·부제목으로 등록 채널과 연결한다", () => {
  const channels = ["이웃집사장", "우리동네사장", "머니로드 - 돈 길치 가이드", "초월스토리 - 돈버는 사장님들", "옆집CEO-보통 사람들의 돈 버는 이야기"]
    .map((channelName, i) => ({ channelName, channelUrl: `https://youtube.com/@channel${i}`, alias: i === 3 ? "초월스토리" : null }));
  assert.equal(new Set(batchChannelNames).size, 12);
  assert.deepEqual((["이웃집 사장", "우동사(우리동네사장)", "머니로드", "초월스토리", "옆집CEO"] as const)
    .map(label => resolveBatchChannel(label, channels).url), channels.map(channel => channel.channelUrl));
  assert.equal(resolveBatchChannel("돈캐는사람들", channels).url, "");
});

test("임의의 새 채널을 그대로 신청하고 등록된 별칭은 원래 채널에 연결한다", () => {
  const catalog = [{ channelName: "창업일지 - 인터뷰", alias: "창업톡", channelUrl: "https://youtube.com/@founders" }];
  assert.equal(resolveBatchChannel("창업톡", catalog).url, catalog[0].channelUrl);
  assert.equal(resolveBatchChannel("창업일지", catalog).url, "");
  assert.equal(resolveBatchChannel("새로 찾은 채널", catalog).name, "새로 찾은 채널");
});

test("등록된 행과 임시 행을 중복 없이 합치고 다른 행의 편집을 보존한다", () => {
  const channels = (["우동사(우리동네사장)", "인생수업", "돈터뷰"] as const).map(label =>
    resolveBatchChannel(label, [{ channelName: "우리동네사장", channelUrl: "https://youtube.com/@example" }]));
  const saved = channels.map((channel, i) => ({ ...emptyAppearance(), id: String(i), channel_name: channel.name, revision: 1, request_status: "requested" as const }));
  const before = { ...saved[0], request_status: "planned" as const };
  const unrelated = { ...emptyAppearance(), channel_name: "직접 추가" };
  const merged = mergeBatchAppearances([unrelated, { ...before, note: "편집 중" }, { ...emptyAppearance(), channel_name: "인생수업" }], { "0": before }, saved, channels);
  assert.deepEqual(merged.map(row => row.channel_name), ["직접 추가", "우리동네사장", "인생수업", "돈터뷰"]);
  assert.equal(merged[1].note, "편집 중");
  assert.equal(merged[1].request_status, "requested");
  assert.equal(merged[2].id, saved[1].id);
});

test("일괄 신청의 저장 순서·재시도·기존 행 갱신·충돌 시 전체 취소를 보장한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table course_youtube_settings(course_id uuid primary key, appearance_not_required boolean not null default false);
      create table course_youtube_appearances(id uuid primary key default gen_random_uuid(), course_id uuid, channel_name text,
        channel_url text default '', landing_utm text default '', sort_order smallint default 0, request_status text default 'planned',
        revision integer default 0, note text, filming_confirmed boolean, filming_at timestamptz, filming_date date, upload_date date,
        created_at timestamptz default now(), updated_at timestamptz);`);
    const migrations = "supabase/migrations/";
    const file = (await readdir(migrations)).find(name => name.endsWith("_youtube_batch_appearances.sql"))!;
    await db.exec(await readFile(migrations + file, "utf8"));
    const id = crypto.randomUUID();
    await db.query("insert into course_youtube_settings(course_id) values($1)", [id]);
    await db.query("insert into course_youtube_appearances(course_id,channel_name,note) values($1,'이웃집 사장','메모')", [id]);
    const batch = (names: string[]) => db.query("select * from request_youtube_appearances($1,$2)", [id, JSON.stringify(names.map(name => ({
      name, names: [name.replaceAll(" ", "")], url: "", utm: "/landing",
    })))]);
    const read = async () => (await db.query<{ channel_name: string; request_status: string; note: string | null; revision: number }>(
      "select channel_name,request_status,note,revision from course_youtube_appearances order by sort_order,created_at"
    )).rows;
    await batch(["이웃집사장", "돈터뷰", "인생수업"]);
    const first = await read();
    assert.deepEqual(first.map(row => row.channel_name), ["이웃집사장", "돈터뷰", "인생수업"]);
    assert.ok(first.every(row => row.request_status === "requested"));
    assert.equal(first[0].note, "메모");
    await batch(["돈터뷰", "이웃집사장"]);
    assert.deepEqual(await read(), first);
    await db.query("update course_youtube_appearances set request_status='confirmed' where channel_name='돈터뷰'");
    await assert.rejects(batch(["배워야산다", "돈터뷰"]), /이미 출연이 확정/);
    await db.query("update course_youtube_settings set appearance_not_required=true");
    await assert.rejects(batch(["머니로드"]), /신청할 수 없습니다/);
    assert.equal((await read()).length, 3);
  } finally { await db.close(); }
});
