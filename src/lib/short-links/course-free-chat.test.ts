import assert from "node:assert/strict";
import test from "node:test";
import { TEMPORARY_FREE_CHAT_URL } from "@/lib/course-operations/course-page-links";
import { createClient } from "@supabase/supabase-js";
import { courseFreeChat } from "./course-free-chat";
import { ShortLinkError } from "./client";
import type { FreeChatSlot, FreeChatState } from "./free-chat";

const workspace = "00000000-0000-4000-8000-000000000001";
const courseId = "00000000-0000-4000-8000-000000000002";
const chat = "https://open.kakao.com/o/example";
const youtube = "https://www.youtube.com/live/example";
const zoom = "https://zoom.us/j/123";
const issued: FreeChatState = {
  shortUrl: "https://bizup.im/Abc1234", activeSlot: "chat", slots: { chat, youtube: null, zoom: null },
};

function fixture(initial: FreeChatState | null = issued) {
  let remote = structuredClone(initial);
  const row = { free_kakao_room_1_link: chat, course_viewing_link: "", encore_zoom_url: "",
    free_kakao_room_1_short_link: initial?.shortUrl ?? "", free_gift_link: "published-page", free_chat_youtube_sync_pending: false };
  const operations: string[] = [];
  let beforeUpdate: (() => void) | undefined;
  const admin = createClient("https://example.supabase.co", "test-key", { global: {
    fetch: async (input, init) => {
      const request = new URL(String(input));
      assert.equal(request.searchParams.get("workspace_id"), `eq.${workspace}`);
      assert.equal(request.searchParams.get("id"), `eq.${courseId}`);
      if (init?.method === "PATCH") {
        beforeUpdate?.();
        for (const [column, value] of Object.entries(row)) {
          const filter = request.searchParams.get(column);
          if (filter !== null && filter !== `eq.${value}`) return Response.json([]);
        }
        Object.assign(row, JSON.parse(String(init.body)));
      }
      return Response.json([{ ...row }]);
    },
  } });
  const read = () => {
    if (!remote) throw new ShortLinkError("미발급", 404);
    return structuredClone(remote);
  };
  const service = courseFreeChat(admin, workspace, courseId, (slot, publicUrl) => {
    assert.equal(publicUrl, row.free_gift_link);
    if (slot === "youtube") operations.push("expire-sales");
    operations.push("expire-list");
  }, {
    getFreeChatState: async () => read(),
    setFreeChatSlot: async (_id: string, slot: FreeChatSlot, value: string | null) => {
      operations.push(`fill:${slot}`);
      const current = read();
      remote = { ...current, slots: { ...current.slots, [slot]: value } };
      return read();
    },
    switchFreeChatSlot: async (_id: string, slot: FreeChatSlot) => {
      operations.push(`switch:${slot}`);
      remote = { ...read(), activeSlot: slot };
      return read();
    },
  });
  return { service, row, operations, conflict: (callback: () => void) => { beforeUpdate = callback; } };
}

test("미발급 강의에 앵콜 줌 주소를 저장하고 전환은 발급 후에만 허용한다", async () => {
  const { service, row, operations } = fixture(null);
  assert.equal((await service.get()).link, null);
  assert.equal((await service.save({ slot: "zoom", destinationUrl: zoom, expectedCourseDestinationUrl: null })).destinations.zoom, zoom);
  assert.equal(row.encore_zoom_url, zoom);
  await assert.rejects(service.switchTo({ slot: "zoom" }), /먼저 발급/);
  assert.deepEqual(operations, ["expire-list"]);
});

test("기존 링크의 단톡방 대상이 임시 주소이면 연결 전환을 차단한다", async () => {
  const { service, operations } = fixture({
    ...issued, activeSlot: "youtube", slots: { chat: TEMPORARY_FREE_CHAT_URL, youtube, zoom: null },
  });
  await assert.rejects(service.switchTo({ slot: "chat" }), /정식 주소/);
  assert.deepEqual(operations, []);
});

test("유튜브 주소 저장과 연결 전환은 독립적이고 활성 주소는 삭제할 수 없다", async () => {
  const { service, row, operations } = fixture();
  const saved = await service.save({ slot: "youtube", destinationUrl: youtube, expectedDestinationUrl: null });
  assert.equal(saved.link?.activeSlot, "chat");
  assert.equal(saved.link?.slots.youtube, youtube);
  assert.equal(row.course_viewing_link, youtube);
  await assert.rejects(service.switchTo({ slot: "zoom" }), /먼저 저장/);
  await assert.rejects(service.switchTo({ slot: "youtube", expectedDestinationUrl: null }), /변경되었습니다/);
  assert.equal((await service.switchTo({ slot: "youtube", expectedDestinationUrl: youtube })).link?.activeSlot, "youtube");
  await assert.rejects(service.save({ slot: "youtube", destinationUrl: null }), /현재 연결/);
  assert.equal((await service.save({ slot: "chat", destinationUrl: null })).link?.slots.chat, null);
  assert.deepEqual(operations, ["fill:youtube", "expire-sales", "expire-list", "switch:youtube", "fill:chat", "expire-list"]);
});

test("이전 화면과 DB 갱신 경합은 오류를 반환하고 최신 주소를 보존한다", async () => {
  const { service, row, conflict } = fixture();
  await assert.rejects(service.save({ slot: "zoom", destinationUrl: zoom, expectedCourseDestinationUrl: chat }), /변경되었습니다/);
  await assert.rejects(service.save({ slot: "chat", destinationUrl: "https://open.kakao.com/o/g5PGIRPi" }), /정식 주소/);
  const latest = "https://zoom.us/j/456";
  conflict(() => { row.encore_zoom_url = latest; });
  await assert.rejects(service.save({ slot: "zoom", destinationUrl: zoom }), /변경되었습니다/);
  assert.equal(row.encore_zoom_url, latest);
  assert.equal((await service.get()).link?.slots.zoom, latest);
});
