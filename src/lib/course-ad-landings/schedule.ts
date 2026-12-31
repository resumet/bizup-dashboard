import { z } from "zod";

export const slots = ["60", "7", "5", "3", "2", "1", "hour_before"] as const;
export function slotLabel(slot: string) {
  return slot === "60" ? "신청 60분 후" : slot === "hour_before" ? "웨비나 1시간 전" : "D-" + slot;
}
export const channels = ["alimtalk", "lms"] as const;
export const templateCode = z.string().trim().max(100).regex(/^[\w.-]*$/, "템플릿 코드를 확인해 주세요.");
export const scheduleInput = z.array(z.object({
  slot: z.enum(slots), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "발송 시각을 확인해 주세요."),
  alimtalk: templateCode, lms: templateCode,
  alimtalkEnabled: z.boolean(), lmsEnabled: z.boolean(),
})).length(slots.length, "예약 시점이 추가되었습니다. 새로고침 후 다시 저장해 주세요.").refine(rows => rows.every((row,i) => row.slot === slots[i]));
export type Schedule = z.infer<typeof scheduleInput>;
export type SavedRule = Schedule[number] & { alimtalkSince: string | null; lmsSince: string | null };
export function editSchedule(saved: SavedRule[]): Schedule {
  return slots.map(slot => {
    const row = saved.find(r => r.slot === slot);
    return { slot, time: row?.time ?? "10:00", alimtalk: row?.alimtalk ?? "", lms: row?.lms ?? "",
      alimtalkEnabled: !!row?.alimtalkSince, lmsEnabled: !!row?.lmsSince };
  });
}
export function stampSchedule(rows: Schedule, previous: SavedRule[], now: string): SavedRule[] {
  return rows.map(row => {
    const old = previous.find(r => r.slot === row.slot);
    return { ...row, alimtalkSince: row.alimtalkEnabled ? old?.alimtalkSince || now : null,
      lmsSince: row.lmsEnabled ? old?.lmsSince || now : null };
  });
}
