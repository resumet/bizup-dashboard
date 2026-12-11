import { randomInt } from "node:crypto";
import writeXlsxFile, { type Row } from "write-excel-file/node";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { formatPhone } from "@/lib/jobs/filter";
import { applicantColumns, type Applicant } from "./model";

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
  const entries = courses.flatMap(course => course.rows.flatMap(row => {
    const phone = normalizeOrderStudentPhone(String(row.phone ?? ""));
    if (!phone || seenPhones.has(phone)) return [];
    seenPhones.add(phone);
    return [{ course, row, phone }];
  }));
  if (!options.includeCallSalesContacts) return entries;

  const remaining = callSalesContacts.map(contact => ({
    contact, phone: normalizeOrderStudentPhone(contact.phone),
  })).filter(({ phone }) => phone && !seenPhones.has(phone) && !options.excludedPhones?.has(phone));
  const groups = remaining.length;
  const finalCount = entries.length + groups;
  // Reserve one random position per equal-sized segment of the finished sheet.
  for (let group = 0; group < groups; group++) {
    const start = Math.floor(group * finalCount / groups);
    const end = Math.floor((group + 1) * finalCount / groups);
    const [{ contact, phone }] = remaining.splice(randomInt(remaining.length), 1);
    entries.splice(randomInt(start, end), 0, {
      phone,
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
  for (const { course, row, phone } of freeStudentRosterEntries(courses, options)) {
    if (simple) {
      sheet.push([row.username, formatPhone(phone)]);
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
