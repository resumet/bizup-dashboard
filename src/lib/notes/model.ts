import { z } from "zod";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";

export const MAX_NOTE_BYTES = 4_000_000;
const block = z.discriminatedUnion("type", [
  z.object({ id: z.uuid(), type: z.literal("text"), text: z.string().max(100_000) }),
  z.object({ id: z.uuid(), type: z.literal("image"), alt: z.string().max(255),
    src: z.string().max(MAX_NOTE_BYTES).regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/) }),
]);
export type NoteBlock = z.infer<typeof block>;
export const noteInput = z.array(block).min(1).max(500).refine(
  (blocks) => blocks.some((b) => b.type === "image" || b.text.trim()) && new Set(blocks.map((b) => b.id)).size === blocks.length,
  "내용이나 사진을 추가해 주세요.",
);
export type NoteCourse = { id: string; name: string; instructor_name: string | null; cohort: string | null };
export function noteCourseLabel(course: NoteCourse) {
  return [course.name, course.instructor_name, course.cohort && formatDashboardCohort(course.cohort)].filter(Boolean).join(" · ");
}
export type NoteSummary = { id: string; summary: string; author_name: string; created_at: string; updated_at: string; course: NoteCourse | null };
export type NoteDetail = NoteSummary & { blocks: NoteBlock[]; author_id: string | null };
export type LinkedCourseNote = Pick<NoteSummary, "id" | "author_name" | "created_at" | "updated_at"> & {
  blocks: (Extract<NoteBlock, { type: "text" }> | Omit<Extract<NoteBlock, { type: "image" }>, "src">)[];
};
export function noteText(blocks: NoteBlock[]) {
  return blocks.map((b) => b.type === "text" ? b.text.trim() : b.alt.trim()).filter(Boolean).join("\n");
}
export function noteDate(value: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
