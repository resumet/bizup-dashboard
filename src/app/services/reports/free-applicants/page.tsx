import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ApplicantMembership } from "@/components/course-operations/applicant-membership";
import { ChannelMembership, MembershipBar } from "@/components/course-operations/channel-membership";
import { BackLink } from "@/components/layout/back-link";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDashboardCohort, formatDashboardWebinarDate } from "@/lib/dashboard/course-metadata";
import { adPlatforms, existingRate } from "@/lib/free-students/membership";
import { loadFreeApplicantReport } from "@/lib/reports/free-applicants-server";

async function Analysis() {
  const report = await loadFreeApplicantReport();
  if (!report) notFound();
  const { rows, total } = report;
  if (!rows.length) return <p className="text-sm text-muted-foreground">집계할 무료강의 신청자가 없습니다.</p>;
  return (
    <>
      <ApplicantMembership counts={total} unit="건" />
      <ChannelMembership channels={report.channels} unit="건" />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">강의별 신청 현황 ({rows.length.toLocaleString("ko-KR")}개)</h2>
        <div className="overflow-hidden rounded-xl border">
          <Table className="tabular-nums">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>강의</TableHead>
                <TableHead>웨비나</TableHead>
                {["전체 신청", "기가입자", "신규 가입자", "미확인", "기가입자 비율"].map(label =>
                  <TableHead key={label} className="text-right">{label}</TableHead>)}
                {adPlatforms.map(platform =>
                  <TableHead key={platform} className="text-center">{platform} · 신규 / 기가입</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(row => {
                const { course } = row;
                return (
                  <TableRow key={course.id}>
                    <TableCell className="min-w-60 max-w-xl whitespace-normal">
                      <Link href={`/services/course-operations/${course.id}/free-students`} prefetch={false}
                        className="font-medium underline-offset-4 hover:underline">
                        {[course.instructor_name, course.name, course.cohort && formatDashboardCohort(course.cohort)].filter(Boolean).join(" · ")}
                      </Link>
                    </TableCell>
                    <TableCell>{formatDashboardWebinarDate(course.free_webinar_at)}</TableCell>
                    {[row.total, row.existing, row.joined, row.unknown].map((value, i) =>
                      <TableCell key={i} className="text-right">{value.toLocaleString("ko-KR")}명</TableCell>)}
                    <TableCell className="text-right font-semibold text-sky-700 dark:text-sky-300">{existingRate(row)}</TableCell>
                    {adPlatforms.map(platform => (
                      <TableCell key={platform}><MembershipBar counts={row.channels[platform]} unit="명" compact /></TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <p className="text-sm text-muted-foreground">
          신청 당시 기존 회원으로 확인된 건수를 미확인을 포함한 전체 신청 건수로 나눕니다. 같은 사람이 여러 강의에 신청하면 강의마다 집계합니다.
        </p>
      </section>
    </>
  );
}

export default function FreeApplicantReportPage() {
  return (
    <main className="mx-auto min-w-0 max-w-[1900px] space-y-6 px-5 py-8 lg:px-8">
      <header className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <BackLink href="/services/reports" aria-label="보고서로 돌아가기" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">무료강의신청자 분석</h1>
      </header>
      <Suspense fallback={<p role="status">강의별 신청자를 집계하고 있습니다.</p>}>
        <Analysis />
      </Suspense>
    </main>
  );
}
