import "server-only";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { hasAdminAccess } from "@/lib/admin/access";
import { COURSE_STATUSES, isSelectableCourse } from "@/lib/course-operations/course-status";
import { loadDashboardCourseRows } from "@/lib/dashboard/search-courses-server";
import { MAX_NOTE_BYTES, noteInput, noteText, type LinkedCourseNote, type NoteDetail, type NoteSummary } from "./model";

const columns = "id,summary,author_name,created_at,updated_at,course:courses!workspace_notes_course_fk(id,name,instructor_name,cohort)";
export class NoteError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export async function noteContext() {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) throw new NoteError("로그인이 필요합니다.", 401);
  const membership = await requireCourseOperationsMembership(user.id);
  return { db: createAdminClient(), workspace: membership.workspace_id as string, user, admin: hasAdminAccess(user.email, membership.role) };
}
type Context = Awaited<ReturnType<typeof noteContext>>;
export async function linkedCourseNotes(workspace: string, courseId: string) {
  const db = createAdminClient();
  const notes: LinkedCourseNote[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await db.from("workspace_note_course_history").select("id,author_name,created_at,updated_at,blocks")
      .eq("workspace_id", workspace).eq("course_id", courseId).order("id").range(offset, offset + 99);
    if (error) throw error;
    notes.push(...data as LinkedCourseNote[]);
    if (data.length < 100) return notes;
  }
}
export async function noteCourseChoices(ctx: Context) {
  const statuses = COURSE_STATUSES.filter((status) => isSelectableCourse({ status }));
  return loadDashboardCourseRows(ctx.db, ctx.workspace, statuses);
}

async function courseChange(ctx: Context, value: unknown, current: string | null = null) {
  if (value === undefined || value === current) return {};
  if (value === null) return { course_id: null };
  const id = z.uuid().safeParse(value);
  if (!id.success) throw new NoteError("관련 강의를 확인해 주세요.", 400);
  const { data, error } = await ctx.db.from("courses").select("status").eq("workspace_id", ctx.workspace).eq("id", id.data).maybeSingle();
  if (error) throw error;
  if (!data || !isSelectableCourse(data)) throw new NoteError("현재 연결할 수 있는 강의를 선택해 주세요.", 400);
  return { course_id: id.data };
}
export async function listNotes(ctx: Context, keyword: string, page = 0): Promise<NoteSummary[]> {
  let query = ctx.db.from("workspace_notes").select(columns).eq("workspace_id", ctx.workspace);
  if (keyword) {
    const characters = Array.from(keyword.replace(/\s+/gu, ""));
    if (!characters.length) return [];
    const pattern = characters.map(char => char.replace(/[.*+?^${}()[\]\\|]/g, "\\$&")).join("\\s*");
    query = query.regexIMatch("search_text", pattern);
  }
  const { data, error } = await query.order("updated_at", { ascending: false }).order("id").range(page * 30, page * 30 + (keyword ? 5 : 30)).overrideTypes<NoteSummary[], { merge: false }>();
  if (error) throw error;
  return data;
}
export async function getNote(ctx: Context, id: string): Promise<NoteDetail | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await ctx.db.from("workspace_notes").select(`${columns},author_id,blocks`).eq("workspace_id", ctx.workspace).eq("id", id).maybeSingle().overrideTypes<NoteDetail | null, { merge: false }>();
  if (error) throw error;
  return data;
}
export function notesResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export function noteFailure(error: unknown) {
  if (error instanceof NoteError) return notesResponse({ message: error.message }, error.status);
  console.error("workspace_notes_failed", error instanceof Error ? error.name : "DatabaseError");
  return notesResponse({ message: "메모를 처리하지 못했습니다. 다시 시도해 주세요." }, 500);
}
export async function changeNote(request: Request, id?: string) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new NoteError("JSON 요청이 필요합니다.", 415);
    if (id && !z.uuid().safeParse(id).success) throw new NoteError("메모를 찾을 수 없습니다.", 404);
    const ctx = await noteContext();
    const raw = await request.text();
    if (Buffer.byteLength(raw) > MAX_NOTE_BYTES) throw new NoteError("사진을 줄여 메모를 4MB 이내로 저장해 주세요.", 413);
    let input: { blocks?: unknown; updatedAt?: string; courseId?: unknown };
    try { input = JSON.parse(raw); } catch { throw new NoteError("메모 형식이 올바르지 않습니다.", 400); }
    if (!input || typeof input !== "object") throw new NoteError("메모 형식이 올바르지 않습니다.", 400);
    const table = ctx.db.from("workspace_notes");
    const deleting = request.method === "DELETE";
    function values() {
      const parsed = noteInput.safeParse(input.blocks);
      if (!parsed.success) throw new NoteError("내용이나 올바른 사진을 추가해 주세요.", 400);
      const body = noteText(parsed.data);
      return { blocks: parsed.data, summary: body.split("\n")[0]?.slice(0, 100) || "사진 메모", search_text: body };
    }
    if (!id) {
      const author = ctx.user.displayName?.trim() || ctx.user.email?.split("@")[0] || "사용자";
      const note = { ...values(), ...await courseChange(ctx, input.courseId) };
      const { data, error } = await table.insert({ ...note, search_text: `${author}\n${note.search_text}`, workspace_id: ctx.workspace, author_name: author, author_id: ctx.user.id }).select("id").single();
      if (error) throw error;
      if (note.course_id) revalidatePath(`/services/course-operations/${note.course_id}`);
      return notesResponse(data, 201);
    }
    const { data: existing, error: readError } = await table.select("author_name,author_id,course_id").eq("id", id).eq("workspace_id", ctx.workspace).maybeSingle();
    if (readError) throw readError;
    if (!existing) throw new NoteError("메모를 찾을 수 없습니다.", 404);
    if (!ctx.admin && existing.author_id !== ctx.user.id) throw new NoteError("작성자 또는 관리자만 변경할 수 있습니다.", 403);
    if (!z.iso.datetime({ offset: true }).safeParse(input.updatedAt).success) throw new NoteError("최종 수정일을 확인해 주세요.", 400);
    const note = deleting ? null : { ...values(), ...await courseChange(ctx, input.courseId, existing.course_id) };
    const mutation = note ? table.update({ ...note, search_text: `${existing.author_name}\n${note.search_text}`, updated_at: new Date().toISOString() }) : table.delete();
    const { data, error } = await mutation.eq("workspace_id", ctx.workspace).eq("id", id).eq("updated_at", input.updatedAt).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new NoteError("다른 변경사항이 있습니다. 메모를 다시 열어 주세요.", 409);
    for (const courseId of new Set([existing.course_id, note?.course_id])) {
      if (courseId) revalidatePath(`/services/course-operations/${courseId}`);
    }
    return notesResponse(data);
  } catch (error) { return noteFailure(error); }
}
