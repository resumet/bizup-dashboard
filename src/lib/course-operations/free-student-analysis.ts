import { applicantTimestamp, type Applicant } from "@/lib/free-students/model";
import { applicantEmailKey, applicantPhoneKey } from "@/lib/free-students/unpaid";

export const FREE_STUDENT_LIMIT = 50;
type Application = Pick<Applicant, "phone" | "email" | "username" | "appliedAt">;
type Entry = { phone: string; email: string; name: string; appliedAt: number | null; courseId: string };
type Student = Omit<Entry, "courseId"> & { courses: Set<string> };

export function createFreeStudentAnalysis() {
  const entries: Entry[] = [];
  const owners = new Map<string, string | null>();
  const courses = new Set<string>();

  function addApplications(courseId: string, rows: readonly Application[]) {
    if (rows.length) courses.add(courseId);
    for (const row of rows) {
      const phone = applicantPhoneKey(row.phone);
      const email = applicantEmailKey(row.email);
      if (phone && email) {
        const previous = owners.get(email);
        owners.set(email, previous === undefined || previous === phone ? phone : null);
      }
      entries.push({ courseId, phone, email, name: typeof row.username === "string" ? row.username.trim() : "",
        appliedAt: applicantTimestamp(row.appliedAt) });
    }
  }

  function result() {
    const people = new Map<string, Student>();
    let excluded = 0;
    // Resolve email-only applications after every course has contributed its phone owners.
    for (const { courseId, phone, email, name, appliedAt } of entries) {
      const owner = owners.get(email);
      if (!phone && (!email || owner === null)) {
        excluded++;
        continue;
      }
      const resolvedPhone = phone || owner || "";
      const key = resolvedPhone || email;
      const student = people.get(key);
      if (!student) {
        people.set(key, { phone: resolvedPhone, email, name, appliedAt, courses: new Set([courseId]) });
        continue;
      }
      student.courses.add(courseId);
      if (appliedAt !== null && (student.appliedAt === null || appliedAt > student.appliedAt)) {
        student.name = name || student.name;
        student.email = email || student.email;
        student.appliedAt = appliedAt;
      }
      student.name ||= name;
      student.email ||= email;
    }
    const students = [...people.values()];
    const ranking = students.sort((a, b) => b.courses.size - a.courses.size
      || (b.appliedAt ?? -1) - (a.appliedAt ?? -1)
      || a.name.localeCompare(b.name, "ko") || a.phone.localeCompare(b.phone) || a.email.localeCompare(b.email))
      .slice(0, FREE_STUDENT_LIMIT).map(student => ({ ...student, courses: [...student.courses] }));
    return { ranking, courseCount: courses.size, studentCount: students.length,
      repeatCount: students.filter(student => student.courses.size > 1).length, excluded };
  }
  return { addApplications, result };
}
