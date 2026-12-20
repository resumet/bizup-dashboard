import Link from "next/link";
import { FREE_STUDENT_LIMIT } from "@/lib/course-operations/free-student-analysis";
import type { loadFreeStudentAnalysis } from "@/lib/course-operations/free-student-analysis-server";
import { formatApplicantDateTime } from "@/lib/free-students/model";
import { formatPhone } from "@/lib/jobs/filter";

const format = new Intl.NumberFormat("ko-KR").format;
type Analysis = NonNullable<Awaited<ReturnType<typeof loadFreeStudentAnalysis>>>;

export function FreeStudentRanking({ labels, ranking, courseCount, studentCount, repeatCount, excluded }: Analysis) {
  const stats = [
    ["신청 기록이 있는 강의", `${format(courseCount)}개`],
    ["무료 강의 신청자", `${format(studentCount)}명`],
    ["2개 이상 강의 신청자", `${format(repeatCount)}명`],
    ["1인 최다 신청 강의", `${format(ranking[0]?.courses.length ?? 0)}개`],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
        {stats.map(([label, value]) => <div key={label} className="bg-card px-4 py-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <section aria-labelledby="free-student-ranking" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="free-student-ranking" className="text-lg font-semibold">무료 강의 신청 수 상위 {format(FREE_STUDENT_LIMIT)}명</h2>
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer text-right text-foreground">집계 기준</summary>
            <ul className="mt-2 max-w-xl list-disc space-y-1 pl-5">
              <li>저장된 전체 무료 신청 명단에서 같은 강의의 중복 신청은 1개로 계산합니다. 기수가 다르면 별도 강의로 셉니다.</li>
              <li>전화번호로 신청자를 구분하고, 번호가 없으면 여러 번호와 연결되지 않은 이메일을 사용합니다.</li>
              <li>신청 강의 수가 같으면 최근 신청순, 이름순으로 정렬합니다. 신청 시각은 한국 시간입니다.</li>
              {excluded > 0 && <li>연락처로 신청자를 구분할 수 없는 {format(excluded)}건은 제외했습니다.</li>}
            </ul>
          </details>
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[780px] text-left text-sm" aria-labelledby="free-student-ranking">
            <thead className="border-b bg-muted/60 text-muted-foreground">
              <tr>
                <th scope="col" className="w-16 px-3 py-3 text-center">순위</th>
                <th scope="col" className="px-4 py-3">수강생</th>
                <th scope="col" className="px-4 py-3 text-right">신청 강의 수</th>
                <th scope="col" className="px-4 py-3">연락처</th>
                <th scope="col" className="px-4 py-3">최근 신청일시</th>
                <th scope="col" className="px-4 py-3">신청 강의</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ranking.map((student, index) => (
                <tr key={student.phone || student.email} className="align-top hover:bg-muted/30">
                  <td className="px-3 py-3 text-center tabular-nums text-muted-foreground">{format(index + 1)}</td>
                  <th scope="row" className="max-w-48 break-all px-4 py-3 font-medium">{student.name || "이름 미입력"}</th>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{format(student.courses.length)}개</td>
                  <td className="max-w-72 break-all px-4 py-3 tabular-nums">{student.phone ? formatPhone(student.phone) : student.email}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{student.appliedAt === null ? "—" :
                    formatApplicantDateTime(new Date(student.appliedAt).toISOString()).slice(0, 16)}</td>
                  <td className="px-4 py-3">
                    <details>
                      <summary className="cursor-pointer whitespace-nowrap font-medium text-primary">강의 목록</summary>
                      <ul className="mt-2 max-w-lg space-y-2">
                        {student.courses.map(id => <li key={id}>
                          <Link prefetch={false} className="break-keep underline-offset-4 hover:underline"
                            href={`/services/course-operations/${id}/free-students`}>{labels[id]}</Link>
                        </li>)}
                      </ul>
                    </details>
                  </td>
                </tr>
              ))}
              {!ranking.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                {excluded ? "연락처로 구분할 수 있는 신청자가 없습니다." : "저장된 무료 강의 신청 내역이 없습니다."}
              </td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
