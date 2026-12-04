import { z } from "zod";
import { parseCourseOptions } from "./validation";

import { isDriveFolderLink } from "../post-sales/model";

export const folderChange = z.object({
  revision: z.number().int().nonnegative(),
  url: z.string().trim().max(2048).refine(value => !value || isDriveFolderLink(value), "Google 드라이브 폴더의 공유 주소를 입력해 주세요."),
});

export const sessionFormats = ["온라인", "오프라인", "VOD", "1:1컨설팅", "그룹컨설팅"] as const;
export const sessionTimePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
export const defaultSessionTime = "20:00";
export const giftFormats = ["PDF", "VOD", "기타"] as const;

const sessionSchema = z.object({
  id: z.uuid(),
  number: z.number().int().positive("회차는 1 이상의 정수로 입력해 주세요."),
  format: z.enum(sessionFormats),
  date: z.iso.date("진행 날짜를 확인해 주세요."),
  time: z.string().regex(sessionTimePattern, "시작시간은 24시간 HH:mm 형식으로 입력해 주세요."),
  timeUndecided: z.boolean().optional(),
  title: z.string().trim().max(300),
  details: z.string().trim().max(20000),
});
const giftSchema = z.object({
  id: z.uuid(), name: z.string().trim().max(300), format: z.enum(giftFormats),
  valueWon: z.number().int().nonnegative().nullable().default(null),
});

export type PaidSession = z.infer<typeof sessionSchema>;
export type PaidGift = z.infer<typeof giftSchema>;

export function nextPaidSession(rows: PaidSession[], startDate: string): PaidSession {
  const last = rows.reduce<PaidSession | undefined>((highest, row) =>
    !highest || row.number > highest.number ? row : highest, undefined);
  const number = (last?.number ?? 0) + 1;
  const date = new Date((last?.date || startDate) + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + (last?.date ? 7 : (number - 1) * 7));
  return { id: crypto.randomUUID(), number, date: date.toISOString().slice(0, 10), time: defaultSessionTime, format: "온라인", title: "", details: "" };
}

export function parseInformationChange(value: unknown) {
  const request = z.object({
    section: z.enum(["sessions", "gifts", "options"]), revision: z.number().int().nonnegative(), rows: z.array(z.unknown()),
  }).parse(value);
  const { section, revision } = request;
  const ids = z.array(z.object({ id: z.uuid() })).parse(request.rows).map(row => row.id);
  if (new Set(ids).size !== ids.length) throw new Error("항목이 중복되었습니다. 새로고침 후 다시 시도해 주세요.");
  if (section === "sessions") {
    const rows = z.array(sessionSchema).parse(request.rows);
    if (new Set(rows.map(row => row.number)).size !== rows.length) throw new Error("이미 등록된 회차입니다.");
    return { section, revision, rows: rows.sort((a, b) => a.number - b.number) };
  }
  if (section === "gifts") return { section, revision, rows: z.array(giftSchema).parse(request.rows) };
  const rows = parseCourseOptions(request.rows).map((row, index) => ({ ...row, id: ids[index] }));
  return { section, revision, rows };
}
