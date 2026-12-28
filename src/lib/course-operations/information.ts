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
export const giftFormats = ["PDF", "VOD", "프로그램 이용권", "기타"] as const;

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

// A header starts each class in the ordered JSON array, including empty classes.
// Legacy arrays contain only sessions and remain valid without a migration.
const classHeader = z.object({ kind: z.literal("class"), id: z.uuid(), name: z.string().trim().max(100) });
export type CurriculumRow = PaidSession | z.infer<typeof classHeader>;
export type CurriculumClass = { id: string; name: string; sessions: PaidSession[] };

export function readClasses(rows: CurriculumRow[]): CurriculumClass[] {
  const classes: CurriculumClass[] = [];
  if (!rows.length || !("kind" in rows[0])) {
    classes.push({ id: "00000000-0000-4000-8000-000000000001", name: "클래스 1", sessions: [] });
  }
  for (const row of rows) {
    if ("kind" in row) classes.push({ id: row.id, name: row.name, sessions: [] });
    else classes[classes.length - 1].sessions.push(row);
  }
  return classes;
}

export function writeClasses(classes: CurriculumClass[]): CurriculumRow[] {
  return classes.flatMap<CurriculumRow>(({ id, name, sessions }) => [{ kind: "class", id, name }, ...sessions]);
}

export function numberSessions(rows: PaidSession[]) {
  return rows.map((row, i) => row.number === i + 1 ? row : { ...row, number: i + 1 });
}

export function moveSession(rows: PaidSession[], from: number, to: number) {
  if (from === to || !rows[from] || !rows[to]) return rows;
  const next = rows.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return numberSessions(next);
}

export function sortSessionsByDate(rows: PaidSession[]) {
  return numberSessions([...rows].sort((a, b) => (a.date || "9999-12-31").localeCompare(b.date || "9999-12-31")));
}

export function minimumSessionDate(previous?: PaidSession) {
  if (!previous?.date) return undefined;
  const date = new Date(previous.date + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return undefined;
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function copySessions(rows: PaidSession[]) {
  return rows.map(row => ({ ...row, id: crypto.randomUUID() }));
}

export function changedSession(row: PaidSession, base?: PaidSession) {
  return !base || row.date !== base.date || !!row.timeUndecided !== !!base.timeUndecided ||
    (!row.timeUndecided && row.time !== base.time) || row.format !== base.format ||
    row.title.trim() !== base.title.trim() || row.details.trim() !== base.details.trim();
}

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
    const rows = request.rows.map(row => row && typeof row === "object" && "kind" in row
      ? classHeader.parse(row) : sessionSchema.parse(row));
    const grouped = rows.some(row => "kind" in row);
    if (grouped && !("kind" in rows[0])) throw new Error("클래스 구성을 확인해 주세요.");
    const classes = readClasses(rows);
    for (const group of classes) {
      if (new Set(group.sessions.map(row => row.number)).size !== group.sessions.length) {
        throw new Error((group.name || "클래스") + "에 이미 등록된 회차입니다.");
      }
      group.sessions.sort((a, b) => a.number - b.number);
    }
    return { section, revision, rows: grouped ? writeClasses(classes) : classes[0].sessions };
  }
  if (section === "gifts") return { section, revision, rows: z.array(giftSchema).parse(request.rows) };
  const rows = parseCourseOptions(request.rows).map((row, index) => ({ ...row, id: ids[index] }));
  return { section, revision, rows };
}
