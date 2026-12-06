import writeXlsxFile, { type Row } from "write-excel-file/node";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { formatPhone } from "@/lib/jobs/filter";
import { applicantColumns, type Applicant } from "./model";
import { applicantPhoneKey } from "./unpaid";

type RosterCourse = { name: string; cohort: string | null; rows: readonly Applicant[] };

export function freeStudentRosterEntries(courses: readonly RosterCourse[]) {
  const seenPhones = new Set<string>();
  return courses.flatMap(course => course.rows.filter(row => {
    const key = applicantPhoneKey(row.phone);
    if (!key) return true;
    if (seenPhones.has(key)) return false;
    seenPhones.add(key);
    return true;
  }).map(row => ({ course, row })));
}

export async function buildFreeStudentRosterWorkbook(
  courses: readonly RosterCourse[],
  format: "simple" | "original",
) {
  const simple = format === "simple";
  // Original timestamps retain the source's timezone and precision.
  const headers = simple ? ["이름", "전화번호"] : [
    "선택 강의명", "기수", ...applicantColumns.map(([, label]) => label.replace("(KST)", "(원본)")),
  ];
  const sheet: Row[] = [headers.map(value => ({ value, fontWeight: "bold" }))];
  for (const { course, row } of freeStudentRosterEntries(courses)) {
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
