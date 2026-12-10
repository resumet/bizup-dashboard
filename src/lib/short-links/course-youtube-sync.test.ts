import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { syncCourseYoutubeSlot } from "./course-youtube-sync";
import { ShortLinkError } from "./client";

const workspaceId = "workspace-one";
const courseId = "course-one";
const youtubeUrl = "https://www.youtube.com/live/first";
const shortUrl = "https://bizup.im/Ab3dE7x";
const initial = {
  course_viewing_link: youtubeUrl,
  free_kakao_room_1_short_link: shortUrl,
  free_chat_youtube_sync_pending: true,
};
type UpdateSlot = NonNullable<Parameters<typeof syncCourseYoutubeSlot>[4]>;

function fixture(patch: Partial<typeof initial> = {}) {
  const row = { ...initial, ...patch };
  const writes: boolean[] = [];
  const admin = createClient("https://test.supabase.co", "fixture-key", {
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.pathname, "/rest/v1/courses");
      assert.equal(init?.method, "PATCH");
      assert.equal(url.searchParams.get("workspace_id"), `eq.${workspaceId}`);
      assert.equal(url.searchParams.get("id"), `eq.${courseId}`);
      for (const field of Object.keys(row) as (keyof typeof row)[]) {
        const filter = url.searchParams.get(field);
        if (filter !== null && filter !== `eq.${row[field]}`) return Response.json([]);
      }
      const change = JSON.parse(String(init.body));
      writes.push(change.free_chat_youtube_sync_pending);
      Object.assign(row, change);
      return Response.json([{ id: courseId, ...row }]);
    } },
  });
  return { row, writes, sync: (update: UpdateSlot) => syncCourseYoutubeSlot(admin, workspaceId, courseId, { ...row }, update) };
}

test("fills or clears the saved slot once and omits calls for unrelated subsequent saves", async () => {
  for (const value of [` ${youtubeUrl} `, ""]) {
    const f = fixture({ course_viewing_link: value });
    const calls: (string | null)[] = [];
    const update: UpdateSlot = async (id, destination) => {
      assert.equal(id, courseId);
      calls.push(destination);
      return "updated";
    };
    assert.equal(await f.sync(update), undefined);
    assert.equal(await f.sync(update), undefined);
    assert.deepEqual(calls, [value.trim() || null]);
    assert.deepEqual(f.writes, [false]);
  }
});

test("a missing room link can be populated on issuance, while a locally recorded missing link needs attention", async () => {
  const newCourse = fixture({ free_kakao_room_1_short_link: "" });
  assert.equal(await newCourse.sync(async () => "not-issued"), undefined);
  assert.equal(newCourse.row.free_chat_youtube_sync_pending, false);

  const oldCourse = fixture();
  assert.match(await oldCourse.sync(async () => "not-issued") ?? "", /다시 발급/);
  assert.equal(oldCourse.row.free_chat_youtube_sync_pending, true);
});

test("a provider error keeps the local change and the next save can retry it", async () => {
  const f = fixture();
  const warning = await f.sync(async () => { throw new ShortLinkError("연결 중인 주소입니다.", 409); });
  assert.match(warning ?? "", /연결 중인 주소.*다시 저장/);
  assert.equal(f.row.course_viewing_link, youtubeUrl);
  assert.equal(f.row.free_chat_youtube_sync_pending, true);
  assert.equal(await f.sync(async () => "updated"), undefined);
  assert.equal(f.row.free_chat_youtube_sync_pending, false);
});

test("a delayed write arriving after a newer save reconciles the latest URL", async () => {
  const f = fixture();
  const newerUrl = "https://www.youtube.com/live/newer";
  const writes: (string | null)[] = [];
  const result = await f.sync(async (_course, url) => {
    writes.push(url);
    if (url === youtubeUrl) {
      f.row.course_viewing_link = newerUrl;
      f.row.free_chat_youtube_sync_pending = false;
    }
    return "updated";
  });
  assert.equal(result, undefined);
  assert.deepEqual(writes, [youtubeUrl, newerUrl]);
  assert.deepEqual(f.writes, [true, false]);
});

test("a missing-link response from before issuance cannot clear a new sync request", async () => {
  const f = fixture({ free_kakao_room_1_short_link: "" });
  let attempts = 0;
  assert.equal(await f.sync(async () => {
    attempts++;
    if (attempts === 1) {
      f.row.free_kakao_room_1_short_link = shortUrl;
      return "not-issued";
    }
    return "updated";
  }), undefined);
  assert.equal(attempts, 2);
  assert.deepEqual(f.writes, [true, false]);
});

test("repeated concurrent edits bound requests and preserve the newest edit for the next save", async () => {
  const f = fixture();
  let attempts = 0;
  assert.match(await f.sync(async () => {
    f.row.course_viewing_link = `https://youtube.com/live/edit-${++attempts}`;
    return "updated";
  }) ?? "", /다시 저장/);
  assert.equal(attempts, 3);
  assert.equal(f.row.free_chat_youtube_sync_pending, true);
  assert.equal(await f.sync(async (_course, url) => {
    assert.equal(url, "https://youtube.com/live/edit-3");
    return "updated";
  }), undefined);
});
