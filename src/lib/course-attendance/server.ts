import "server-only";
import { defaultDesign } from "./model";
import { z } from "zod";
import { authorizeFreeStudents, FreeStudentsError, loadFreeStudents } from "@/lib/free-students/server";
import { loadPaidRosterSnapshot } from "@/lib/course-orders/server";
import { coursePayerContacts } from "@/lib/free-students/unpaid";
import { attendanceGiftUrl, attendanceOrigin, courseTitle } from "./public";
import { scheduleEditorImageCleanup } from "@/lib/editor-images/cleanup";
import { COURSE_DOCUMENT_IMAGE_BUCKET } from "@/lib/course-documents/server";
import type { AttendanceBook, AttendanceData } from "./model";
import { buildAttendanceReport, type CheckIn } from "./report";

type Access = Awaited<ReturnType<typeof authorizeFreeStudents>>;
const fields = "id,round,notice,design,published,version";
function normalizeBook(row: AttendanceBook & { notice: string }) {
  const { notice, ...book } = row;
  return { ...book, design: book.design ?? defaultDesign(notice) };
}
async function getBooks({ admin, course }: Access) {
  const { data, error } = await admin.from("course_attendance_books").select(fields).eq("course_id", course.id).order("round");
  if (error) throw new Error("출석부 조회 실패");
  return data.map(normalizeBook);
}
async function ensureBooks(access: Access) {
  const books = await getBooks(access);
  if (books.length === 2) return books;
  const missing = [1, 2].filter(round => !books.some(b => b.round === round))
    .map(round => ({ course_id: access.course.id, round }));
  const { error } = await access.admin.from("course_attendance_books")
    .upsert(missing, { onConflict: "course_id,round", ignoreDuplicates: true });
  if (error) throw new Error("출석부 생성 실패");
  const result = await getBooks(access);
  if (result.length !== 2) throw new Error("출석부 생성 실패");
  return result;
}
async function checkIns({ admin }: Access, book: string) {
  const rows: CheckIn[] = [];
  // Read oldest first, so new arrivals do not shift previously read pages.
  for (;;) {
    const { data, error } = await admin.from("course_attendance_entries")
      .select("kakao_id,name,phone,email,course_name,attended_at").eq("book_id", book)
      .order("attended_at").order("entry_id").range(rows.length, rows.length + 499);
    if (error) throw new Error("출석자 조회 실패");
    rows.push(...data.map(row => ({ ...row, email: row.email ?? "", kakao_id: row.kakao_id ?? "phone:" + row.phone })));
    if (data.length < 500) return rows.reverse();
  }
}
export async function loadAttendance(access: Access): Promise<AttendanceData> {
  const { admin, user, course } = access;
  const books = await ensureBooks(access);
  const title = courseTitle(course);
  const settings = { books, title, origin: attendanceOrigin(), giftUrl: await attendanceGiftUrl(books[0].id) };
  const [one, two, free, paid] = await Promise.allSettled([
    checkIns(access, books[0].id), checkIns(access, books[1].id),
    loadFreeStudents(admin, course.id), loadPaidRosterSnapshot(admin, course.id, user.id).then(coursePayerContacts),
  ]);
  if (one.status === "rejected" || two.status === "rejected") {
    return { ...settings, report: null, reportError: "출석자 명단을 불러오지 못했습니다. 명단을 새로고침해 주세요." };
  }
  if (free.status === "rejected" || paid.status === "rejected") {
    return { ...settings, report: buildAttendanceReport(title, null, [], one.value, two.value),
      reportError: "신청·결제 명단을 불러오지 못해 출석 기록만 표시합니다. 명단을 새로고침해 주세요." };
  }
  return { ...settings, report: buildAttendanceReport(title, free.value?.rows ?? null, paid.value, one.value, two.value) };
}

const pageSchema = z.object({
  background: z.string().regex(/^#[0-9a-f]{6}$/i),
  title: z.string().trim().max(150), content: z.string().trim().max(5000),
  gifts: z.string().trim().max(3000), imageUrl: z.string().max(2048).default(""),
});
const editSchema = z.object({
  id: z.uuid(), version: z.number().int().positive(), published: z.boolean(),
  design: z.object({ entry: pageSchema, complete: pageSchema }),
});
export async function saveAttendance({ admin, course }: Access, body: unknown) {
  const parsed = editSchema.safeParse(body);
  if (!parsed.success) throw new FreeStudentsError("페이지 입력값을 확인해 주세요.");
  const { id, version, ...changes } = parsed.data;
  const prefix = admin.storage.from(COURSE_DOCUMENT_IMAGE_BUCKET)
    .getPublicUrl(`${course.workspace_id}/${course.id}/attendance/`).data.publicUrl;
  for (const page of Object.values(changes.design)) {
    if (page.imageUrl && (!page.imageUrl.startsWith(prefix) || !/^[a-f0-9-]{36}\.webp$/.test(page.imageUrl.slice(prefix.length)))) {
      throw new FreeStudentsError("이 강의 출석부에 올린 이미지를 선택해 주세요.");
    }
  }
  const { data, error } = await admin.from("course_attendance_books").update({ ...changes, version: version + 1 })
    .eq("course_id", course.id).eq("id", id).eq("version", version).select(fields).maybeSingle();
  if (error) throw new Error("출석부 저장 실패");
  if (!data) throw new FreeStudentsError("출석부 정보가 변경되었습니다. 페이지를 새로고침해 주세요.", 409);
  scheduleEditorImageCleanup();
  return normalizeBook(data);
}
