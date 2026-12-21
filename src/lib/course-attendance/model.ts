export type AttendancePageDesign = {
  background: string; title: string; content: string; gifts: string; button: string; url: string;
};
export function defaultDesign(notice = "") {
  const base = { background: "#eff6ff", title: "", content: notice, gifts: "", button: "", url: "" };
  return {
    entry: base,
    complete: { ...base, background: "#ecfdf5", title: "출석이 완료되었습니다.", content: "", button: "강의 자세히 보기" },
  };
}
export type AttendanceBook = {
  id: string; round: 1 | 2; design: ReturnType<typeof defaultDesign>; published: boolean; version: number;
};
export type PublicBook = {
  title: string; round: 1 | 2; entry: AttendancePageDesign;
};
export type AttendancePerson = {
  name: string; phone: string; email: string; course: string;
  applied: boolean; paid: boolean; first: string; second: string;
};
export type AttendanceReport = {
  people: AttendancePerson[];
  first: AttendancePerson[];
  second: AttendancePerson[];
  hasRoster: boolean;
  excluded: number;
};
export type AttendanceData = {
  title: string; books: AttendanceBook[]; origin: string;
  report: AttendanceReport | null; reportError?: string;
};
export function attendancePath(id: string) { return "/attendance/" + id; }
export function attendanceApi(id: string) { return "/api/public/attendance/" + id; }
export type AttendanceSection = {
  key: string; title: string; rows: AttendancePerson[]; base: string; total: number;
};
export function attendanceSections(report: AttendanceReport): AttendanceSection[] {
  const { people, first, second } = report;
  const free = people.filter(p => p.applied);
  const neither = (p: AttendancePerson) => !p.first && !p.second;
  const onlyFirst = (p: AttendancePerson) => !!p.first && !p.second;
  const onlySecond = (p: AttendancePerson) => !p.first && !!p.second;
  const both = (p: AttendancePerson) => !!p.first && !!p.second;
  const allBoth = people.filter(both);
  const sections: AttendanceSection[] = [
    { key: "first", title: "1차 출석자", rows: first, base: "전체 출석 기록", total: first.length + second.length },
    { key: "second", title: "2차 출석자", rows: second, base: "전체 출석 기록", total: first.length + second.length },
  ];
  const addFree = (key: string, title: string, condition: (p: AttendancePerson) => boolean) =>
    sections.push({ key, title, rows: free.filter(condition), base: "무료 신청자", total: free.length });
  addFree("A", "무료 신청 · 모두 미출석", neither);
  addFree("B", "무료 신청 · 1차만 출석", onlyFirst);
  addFree("C", "무료 신청 · 2차만 출석", onlySecond);
  sections.push({ key: "D", title: "무료 미신청 · 1차·2차 모두 출석", rows: allBoth.filter(p => !p.applied),
    base: "모두 출석", total: allBoth.length });
  addFree("E", "무료 신청 · 결제", p => p.paid);
  addFree("F", "무료 신청 · 미결제", p => !p.paid);
  for (const [key, base, group] of [
    ["G", "1차·2차 모두 출석", allBoth],
    ["H", "1차만 출석", people.filter(onlyFirst)],
    ["I", "2차만 출석", people.filter(onlySecond)],
    ["J", "모두 미출석", people.filter(neither)],
  ] as const) {
    for (const paid of [true, false]) {
      sections.push({ key: key + (paid ? "1" : "2"), title: base + (paid ? " · 결제" : " · 미결제"),
        rows: group.filter(p => p.paid === paid), base, total: group.length });
    }
  }
  return sections;
}

export const attendanceHeaders = ["이름", "전화번호", "이메일", "강의명", "1차 출석시간 (KST)", "2차 출석시간 (KST)", "무료 신청", "결제"];
export function attendanceCells(row: AttendancePerson) {
  return [row.name, row.phone, row.email, row.course, row.first, row.second, row.applied ? "신청" : "미신청", row.paid ? "결제" : "미결제"];
}
export function attendanceShare(count: number, total: number) {
  return total ? (count / total).toLocaleString("ko-KR", { style: "percent", maximumFractionDigits: 1 }) : "—";
}
