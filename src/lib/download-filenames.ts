import type { InstructorContractDetail } from "@/lib/contracts/instructor-contract";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";

function filenameSegment(value: string | null | undefined, fallback: string) {
  const safe = value?.trim().replace(/[\\/:*?"<>|]/gu, "_").replace(/\s+/gu, " ");
  return safe ? Array.from(safe).slice(0, 80).join("") : fallback;
}

export function instructorContractPdfFilename({ values }: Pick<InstructorContractDetail, "values">) {
  return [
    filenameSegment(values.instructorName, "강사명미입력"),
    filenameSegment(values.lectureName, "강의명미입력"),
    filenameSegment(values.contractDate, "계약일자미입력"),
  ].join("-") + ".pdf";
}

export function paidRosterXlsxFilename(course: {
  instructor_name?: string | null; name?: string | null; cohort?: string | null;
}, now = new Date()) {
  return [
    filenameSegment(course.instructor_name, "강사명미입력"),
    filenameSegment(course.name, "강의명미입력"),
    filenameSegment(formatDashboardCohort(course.cohort), "기수 미정"),
    toKoreaDate(now.toISOString()),
    "유료수강생명단",
  ].join("-") + ".xlsx";
}

export function attachmentDisposition(filename: string) {
  const encoded = encodeURIComponent(filename).replace(/['()*]/gu, ch => "%" + ch.charCodeAt(0).toString(16));
  return "attachment; filename*=UTF-8''" + encoded;
}
