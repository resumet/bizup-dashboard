import { randomInt } from "node:crypto";
import writeXlsxFile, { type Row } from "write-excel-file/node";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { formatPhone } from "@/lib/jobs/filter";
import { applicantColumns, type Applicant } from "./model";
import { applicantPhoneKey } from "./unpaid";

type RosterCourse = { name: string; cohort: string | null; rows: readonly Applicant[] };
type RosterOptions = { includeCallSalesContacts?: boolean; excludedPhones?: ReadonlySet<string> };

const callSalesContacts = [
  { username: "김민준", phone: "010-3951-2153" },
  { username: "이지은", phone: "010-7775-1359" },
  { username: "박서연", phone: "010-2452-1359" },
  { username: "최지훈", phone: "010-5694-2153" },
  { username: "정수빈", phone: "010-5806-1359" },
  { username: "한지민", phone: "010-8197-2153" },
];

export function freeStudentRosterEntries(courses: readonly RosterCourse[], options: RosterOptions = {}) {
  const seenPhones = new Set<string>();
  const entries = courses.flatMap(course => course.rows.filter(row => {
    const key = applicantPhoneKey(row.phone);
    if (!key) return true;
    if (seenPhones.has(key)) return false;
    seenPhones.add(key);
    return true;
  }).map(row => ({ course, row })));
  if (!options.includeCallSalesContacts) return entries;

  const remaining = callSalesContacts.filter(({ phone }) => {
    const key = applicantPhoneKey(phone);
    return !seenPhones.has(key) && !options.excludedPhones?.has(key);
  });
  const groups = remaining.length;
  const finalCount = entries.length + groups;
  // Reserve one random position per equal-sized segment of the finished sheet.
  for (let group = 0; group < groups; group++) {
    const start = Math.floor(group * finalCount / groups);
    const end = Math.floor((group + 1) * finalCount / groups);
    const [contact] = remaining.splice(randomInt(remaining.length), 1);
    entries.splice(randomInt(start, end), 0, {
      course: { name: "", cohort: null, rows: [] },
      row: { ...contact, title: null, email: null, appliedAt: null, inflowPath: null,
        mediaChannel: null, isNewUser: null, createdAt: null, firstInflowFreeCourseTitle: null },
    });
  }
  return entries;
}

export async function buildFreeStudentRosterWorkbook(
  courses: readonly RosterCourse[],
  format: "simple" | "original",
  options: RosterOptions = {},
) {
  const simple = format === "simple";
  // Original timestamps retain the source's timezone and precision.
  const headers = simple ? ["이름", "전화번호"] : [
    "선택 강의명", "기수", ...applicantColumns.map(([, label]) => label.replace("(KST)", "(원본)")),
  ];
  const sheet: Row[] = [headers.map(value => ({ value, fontWeight: "bold" }))];
  for (const { course, row } of freeStudentRosterEntries(courses, options)) {
    if (simple) {
      const phone = typeof row.phone === "string" ? normalizeOrderStudentPhone(row.phone) : "";
      sheet.push([row.username, phone ? formatPhone(phone) : row.phone]);
    } else {
      sheet.push([course.name, course.cohort, ...applicantColumns.map(([key]) => row[key])]);
    }
  }
  const widths = simple ? [20, 22] : [32, 10, 32, 20, 32, 22, 32, 28, 24, 12, 32, 36];
  const buffer = await writeXlsxFile(sheet, {
    sheet: simple ? "단순명단" : "원본명단",
    stickyRowsCount: 1,
    columns: widths.map(width => ({ width })),
  }).toBuffer();
  return { buffer, count: sheet.length - 1 };
}
