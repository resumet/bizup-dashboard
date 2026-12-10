import "server-only";
import { z } from "zod";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import type { createAdminClient } from "@/lib/supabase/admin";
import { getFreeChatState, setFreeChatSlot, ShortLinkError, switchFreeChatSlot } from "./client";
import { freeChatSlotSchema, type FreeChatSlot, type FreeChatState } from "./free-chat";
import { courseFieldLinkRequest } from "./model";

const url = courseFieldLinkRequest.shape.destination_url.nullable();
const switchInput = z.object({ slot: freeChatSlotSchema, expectedDestinationUrl: url.optional() }).strict();
const saveInput = switchInput.extend({
  destinationUrl: url,
  expectedCourseDestinationUrl: z.string().max(2000).nullable().optional(),
});
const slotColumns = { chat: "free_kakao_room_1_link", youtube: "course_viewing_link", zoom: "encore_zoom_url" } as const;
const fields = "free_kakao_room_1_link,course_viewing_link,encore_zoom_url,free_kakao_room_1_short_link,free_gift_link";
type Course = Record<(typeof slotColumns)[FreeChatSlot] | "free_kakao_room_1_short_link" | "free_gift_link", string>;
const conflict = () => new ShortLinkError("다른 화면에서 주소가 변경되었습니다. 새로고침한 뒤 다시 시도해 주세요.", 409);
const provider = { getFreeChatState, setFreeChatSlot, switchFreeChatSlot };

function result(course: Course, link: FreeChatState | null) {
  return { link, destinations: { chat: course.free_kakao_room_1_link, youtube: course.course_viewing_link, zoom: course.encore_zoom_url } };
}

export function courseFreeChat(admin: ReturnType<typeof createAdminClient>, workspaceId: string, courseId: string,
  invalidate: (slot: FreeChatSlot, publicUrl: string) => void, api = provider) {
  async function readCourse(): Promise<Course> {
    const { data, error } = await admin.from("courses").select(fields).eq("workspace_id", workspaceId).eq("id", courseId).maybeSingle();
    if (error) throw new ShortLinkError("강의 주소를 불러오지 못했습니다.", 503);
    if (!data) throw new ShortLinkError("강의를 찾을 수 없습니다.", 404);
    return data;
  }

  async function readLink() {
    try { return await api.getFreeChatState(courseId); }
    catch (error) {
      if (error instanceof ShortLinkError && error.status === 404) return null;
      throw error;
    }
  }

  function checkExpected(slot: FreeChatSlot, link: FreeChatState | null, expected: string | null | undefined) {
    if (expected !== undefined && (link?.slots[slot] ?? null) !== expected) throw conflict();
  }

  return {
    async get() {
      const course = await readCourse();
      return result(course, await readLink());
    },
    async switchTo(body: unknown) {
      const parsed = switchInput.safeParse(body);
      if (!parsed.success) throw new ShortLinkError("전환할 연결 대상을 확인해 주세요.", 400);
      const { slot, expectedDestinationUrl } = parsed.data;
      const course = await readCourse();
      const link = await readLink();
      if (!link) throw new ShortLinkError("무료단톡방1 짧은 주소를 먼저 발급해 주세요.", 409);
      checkExpected(slot, link, expectedDestinationUrl);
      if (!link.slots[slot]) throw new ShortLinkError("해당 주소를 먼저 저장해 주세요.", 409);
      if (slot === "chat" && isTemporaryFreeChatUrl(link.slots.chat)) throw new ShortLinkError("무료단톡방1의 정식 주소를 먼저 저장해 주세요.", 409);
      return result(course, await api.switchFreeChatSlot(courseId, slot));
    },
    async save(body: unknown) {
      const parsed = saveInput.safeParse(body);
      if (!parsed.success) throw new ShortLinkError("연결 대상과 HTTP 또는 HTTPS 주소를 확인해 주세요.", 400);
      const { slot, destinationUrl, expectedDestinationUrl, expectedCourseDestinationUrl } = parsed.data;
      if (slot === "chat" && isTemporaryFreeChatUrl(destinationUrl)) throw new ShortLinkError("무료단톡방1의 정식 주소를 입력해 주세요.", 400);
      const column = slotColumns[slot];
      const course = await readCourse();
      if (expectedCourseDestinationUrl !== undefined && (course[column] || null) !== expectedCourseDestinationUrl) throw conflict();
      const before = await readLink();
      checkExpected(slot, before, expectedDestinationUrl);
      if (before?.activeSlot === slot && !destinationUrl) throw new ShortLinkError("현재 연결 중인 주소입니다. 다른 대상으로 전환한 뒤 삭제해 주세요.", 409);
      const changedRemote = before !== null && before.slots[slot] !== destinationUrl;
      const link = changedRemote ? await api.setFreeChatSlot(courseId, slot, destinationUrl) : before;
      let update = admin.from("courses").update({
        [column]: destinationUrl ?? "",
        ...(slot === "youtube" ? { free_chat_youtube_sync_pending: false } : {}),
        updated_at: new Date().toISOString(),
      }).eq("workspace_id", workspaceId).eq("id", courseId).eq(column, course[column]);
      if (!before) update = update.eq("free_kakao_room_1_short_link", course.free_kakao_room_1_short_link);
      const { data: saved, error } = await update.select(fields).maybeSingle();
      if (!saved || error) {
        // Undo our provider write only while it still holds our value. A newer course save wins.
        if (changedRemote && before) {
          const current = await readCourse();
          const remote = await readLink();
          const latest = current[column] === course[column] ? before.slots[slot] : current[column] || null;
          if (remote?.slots[slot] === destinationUrl && latest !== destinationUrl) {
            if (slot === "chat" && isTemporaryFreeChatUrl(latest)) throw conflict();
            await api.setFreeChatSlot(courseId, slot, latest);
          }
        }
        if (error) throw new ShortLinkError("강의 주소를 저장하지 못했습니다. 저장 상태를 다시 확인해 주세요.", 503);
        throw conflict();
      }
      invalidate(slot, saved.free_gift_link);
      return result(saved, link);
    },
  };
}
