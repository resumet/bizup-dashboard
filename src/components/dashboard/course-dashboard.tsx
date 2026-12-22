import { EncoreCourseChip } from "@/components/course-operations/encore-course-chip";
import { ErpOrderImportDialog } from "@/components/course-operations/erp-order-import-dialog";
import { isSelectableCourse } from "@/lib/course-operations/course-status";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import type { loadHomeDashboard } from "@/lib/dashboard/home-data";
import { courseDetailPath } from "@/lib/course-operations/course-menu";
import {
  ArrowRight,
  BookOpenCheck,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  CircleAlert,
  Clock3,
  MapPin,
  NotebookPen,
  PlaneTakeoff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DashboardCourseOptions } from "@/components/dashboard/dashboard-course-options";
import { DashboardMenuSearch } from "@/components/dashboard/dashboard-menu-search";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PreparationStatusTable } from "@/components/dashboard/preparation-status-table";

const numberFormatter = new Intl.NumberFormat("ko-KR");
const DASHBOARD_QUICK_LINKS = [
  { label: "근태", href: "/hr/leave", icon: CalendarCheck2 },
  { label: "업무일지", href: "/hr", icon: NotebookPen },
  { label: "팀일정", href: "/calendar", icon: CalendarRange },
  { label: "강의일정 플래너", href: "/services/course-schedule-planner", icon: CalendarClock },
  { label: "출장보고서", href: "/services/business-trip-reports", icon: PlaneTakeoff },
] as const;

function won(value: number | null) {
  return value === null ? "-" : `${numberFormatter.format(Math.round(value))}원`;
}

function SectionHeader({
  title,
  href,
}: {
  title: string;
  href: string;
}) {
  return (
    <CardHeader className="border-b px-5 py-4 sm:px-6">
      <CardTitle className="text-lg font-semibold tracking-tight">
        <Link href={href} className="rounded-sm transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">
          {title}
        </Link>
      </CardTitle>
    </CardHeader>
  );
}

function EmptyState({ children }: { children: string }) {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed bg-slate-50/70 px-5 text-center text-sm text-muted-foreground">
      <CalendarClock className="mb-3 size-6 text-slate-400" aria-hidden="true" />
      {children}
    </div>
  );
}

function ErrorState({ children }: { children: string }) {
  return (
    <div className="flex min-h-24 items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 text-sm text-red-700">
      <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
      {children}
    </div>
  );
}

function dateLabel(value: string) {
  if (!value) return "일정 미정";
  const date = new Date(`${value}T00:00:00+09:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "short",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

type SectionProps<T> = {
  data: Promise<T | null>;
  label: string;
  children: (value: T) => ReactNode;
};

async function SectionContent<T>({ data, label, children }: SectionProps<T>) {
  const value = await data;
  if (value === null) return <ErrorState>{`${label} 정보를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.`}</ErrorState>;
  return children(value);
}

function DashboardSection<T>(props: SectionProps<T>) {
  return (
    <Suspense fallback={<div role="status" className="min-h-16 animate-pulse rounded-xl bg-slate-100"><span className="sr-only">{props.label} 불러오는 중</span></div>}>
      <SectionContent {...props} />
    </Suspense>
  );
}

export function CourseDashboard({ data, userName, todayLabel }: {
  data: ReturnType<typeof loadHomeDashboard>;
  userName: string;
  todayLabel: string;
}) {
  return (
    <main className="min-h-dvh bg-slate-50/70">
      <div className="mx-auto max-w-[1600px] px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <div className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
            <h1 className="shrink-0 text-3xl font-semibold tracking-[-0.035em] text-slate-950">
              <Link href="/my-dashboard" className="rounded-sm text-blue-700 underline decoration-blue-300 underline-offset-4 transition-colors hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">
                {userName}
              </Link>
              님 안녕하세요.
            </h1>
            <nav aria-label="업무 빠른 이동" className="flex flex-wrap items-center gap-2">
              {DASHBOARD_QUICK_LINKS.map(({ label, href, icon: Icon }) => (
                <Button key={href} variant="outline" size="sm" className="bg-white shadow-sm" asChild>
                  <Link href={href}>
                    <Icon aria-hidden="true" />
                    {label}
                  </Link>
                </Button>
              ))}
              <Suspense fallback={<Button variant="outline" size="sm" disabled>ERP 결제내역 가져오기</Button>}>
                <SectionContent data={data.search} label="ERP 강의">
                  {({ courses }) => <ErpOrderImportDialog courses={courses.filter(isSelectableCourse)} />}
                </SectionContent>
              </Suspense>
            </nav>
          </div>
          <div className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm">
            <CalendarDays className="size-4 text-blue-600" aria-hidden="true" />
            {todayLabel}
          </div>
        </div>

        <Suspense fallback={null}>
          <SectionContent data={data.webinarBriefs} label="웨비나 진행">
            {courses => courses.length ? (
              <nav aria-label="오늘 진행되는 웨비나 정보보기" className="mb-5 grid gap-2">
                {courses.map(course => (
                  <Link key={course.id} href={`${courseDetailPath(course.id)}/webinar-brief`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-blue-200 bg-blue-50 px-5 py-4 text-blue-950 hover:border-blue-400">
                    <strong>오늘 진행되는 웨비나 정보보기</strong>
                    <span className="text-sm">{course.timing} · {course.label}</span>
                    <ArrowRight className="ml-auto size-4" aria-hidden="true" />
                  </Link>
                ))}
              </nav>
            ) : null}
          </SectionContent>
        </Suspense>

        <DashboardSection data={data.search} label="메뉴 및 강사 검색">
          {({ courses, customKeywords }) => <DashboardMenuSearch courses={courses} customKeywords={customKeywords} />}
        </DashboardSection>

        <DashboardSection data={data.wbs} label="WBS">
          {(wbs) => <PreparationStatusTable rows={wbs.statuses} />}
        </DashboardSection>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card className="gap-0 overflow-hidden border-slate-200 bg-white py-0 shadow-sm">
            <SectionHeader title="현재 진행 중인 강의" href="/services/course-operations" />
            <CardContent className="p-4 sm:p-5">
              <DashboardSection data={data.courses} label="강의">
                {(courses) => courses.length ? (
                  <div className="space-y-2.5">
                    {courses.map((course) => (
                      <DropdownMenu key={course.id}>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`${course.name} 이동 메뉴 열기`}
                            className="group flex w-full items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 data-[state=open]:border-blue-300 data-[state=open]:bg-blue-50/60"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-700 group-data-[state=open]:text-blue-700"><EncoreCourseChip status={course.status} />{course.name}</p>
                              <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                                {course.instructor || "강사 미정"} | {course.webinarDate} | {course.cohort || "기수 미정"}
                              </p>
                            </div>
                            {course.countdown ? <Badge variant="secondary" className="mt-0.5 shrink-0 bg-blue-50 text-blue-700">{course.countdown}</Badge> : null}
                            <ChevronDown className="mt-1 size-4 shrink-0 text-slate-400 transition-transform group-data-[state=open]:rotate-180 group-data-[state=open]:text-blue-600" aria-hidden="true" />
                          </button>
                        </DropdownMenuTrigger>
                        <DashboardCourseOptions courseId={course.id} />
                      </DropdownMenu>
                    ))}
                  </div>
                ) : <EmptyState>현재 진행 중인 강의가 없습니다.</EmptyState>}
              </DashboardSection>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden border-slate-200 bg-white py-0 shadow-sm">
            <SectionHeader title="강의별 해야할 일" href="/services/course-wbs" />
            <CardContent className="p-4 sm:p-5">
              <DashboardSection data={data.wbs} label="WBS">
                {(wbs) => wbs.tasks.length ? (
                  <div className="space-y-2.5">
                    {wbs.tasks.slice(0, 4).map((task) => (
                      <Link key={`${task.courseId}-${task.itemId}`} href={`/services/course-wbs?courseId=${task.courseId}`} className="group flex gap-3 rounded-xl border border-slate-200 p-3.5 transition-colors hover:border-violet-300 hover:bg-violet-50/40">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-violet-800">{task.title}</p>
                          <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                            {task.instructorName || "강사 미정"} | {task.courseName} | {task.title} | {dateLabel(task.scheduledDate)} | {task.owner || "담당자 미정"}
                          </p>
                        </div>
                        <Badge variant={task.timing === "overdue" ? "destructive" : "secondary"} className="mt-0.5">
                          {task.timing === "overdue" ? "지연" : task.timing === "today" ? "오늘" : "예정"}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                ) : <EmptyState>현재 확인할 WBS 업무가 없습니다.</EmptyState>}
              </DashboardSection>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden border-slate-200 bg-white py-0 shadow-sm">
            <SectionHeader title="오늘 일정" href="/calendar" />
            <CardContent className="p-4 sm:p-5">
              <DashboardSection data={data.schedules} label="오늘 일정">
                {(schedules) => schedules.length ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    {schedules.slice(0, 4).map((schedule) => (
                      <Link key={schedule.id} href={schedule.href} className="group rounded-xl border border-slate-200 p-4 transition-colors hover:border-amber-300 hover:bg-amber-50/40">
                        <div className="flex items-start justify-between gap-3">
                          <p className="line-clamp-2 font-semibold text-slate-900 group-hover:text-amber-800">{schedule.title}</p>
                          <ArrowRight className="mt-1 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                        </div>
                        <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                          <p className="flex items-center gap-2"><Clock3 className="size-3.5 text-amber-600" aria-hidden="true" />{schedule.time}</p>
                          <p className="flex items-center gap-2"><BookOpenCheck className="size-3.5 text-amber-600" aria-hidden="true" />{schedule.detail}</p>
                          {schedule.location ? <p className="flex items-center gap-2"><MapPin className="size-3.5 text-amber-600" aria-hidden="true" />{schedule.location}</p> : null}
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : <EmptyState>오늘 등록된 일정이 없습니다.</EmptyState>}
              </DashboardSection>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden border-slate-200 bg-white py-0 shadow-sm">
            <SectionHeader title="휴가자 정보" href="/hr/leave" />
            <CardContent className="p-4 sm:p-5">
              <DashboardSection data={data.leaves} label="휴가자">
                {(leaves) => leaves.length ? (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                    {leaves.map((leave) => (
                      <Link key={leave.id} href={leave.href} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 font-semibold text-emerald-800">{leave.name.slice(0, 1)}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-slate-900">{leave.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {leave.status === "today" ? leave.unit : `${dateLabel(leave.leaveDate)} · ${leave.unit}`}
                          </p>
                        </div>
                        <Badge
                          variant={leave.status === "pending" ? "outline" : "secondary"}
                          className={leave.status === "today"
                            ? "shrink-0 bg-emerald-100 text-emerald-800"
                            : leave.status === "pending"
                              ? "shrink-0 border-amber-300 bg-amber-50 text-amber-800"
                              : "shrink-0 bg-blue-50 text-blue-700"}
                        >
                          {leave.status === "today" ? "오늘" : leave.status === "pending" ? "미승인" : "예정"}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                ) : <EmptyState>오늘부터 일주일 이내 휴가자가 없습니다.</EmptyState>}
              </DashboardSection>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden border-slate-200 bg-white py-0 shadow-sm">
            <SectionHeader title="외부 마케팅 진행 강의" href="/services/external-marketing" />
            <CardContent className="p-4 sm:p-5">
              <DashboardSection data={data.externalMarketing} label="외부 마케팅">
                {(externalMarketing) => externalMarketing.length ? (
                  <div className="space-y-2.5">
                    {externalMarketing.slice(0, 4).map((project) => (
                      <Link key={project.dashboardId} href={`/services/external-marketing/${project.dashboardId}?tab=performance`} className="group block rounded-xl border border-slate-200 p-3.5 transition-colors hover:border-rose-300 hover:bg-rose-50/40">
                        <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-rose-800">{project.courseName || "강의명 미입력"}</p>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {project.instructorName || "강사 미정"} | {project.cohort || "기수 미정"}
                        </p>
                        <dl className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
                          <div>
                            <dt className="text-[11px] text-muted-foreground">집행금액</dt>
                            <dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{won(project.spend)}</dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-muted-foreground">랜딩접수 DB / 단가</dt>
                            <dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{numberFormatter.format(project.landingLeads)}건</dd>
                            <dd className="mt-0.5 text-xs tabular-nums text-muted-foreground">단가 {won(project.landingLeadCost)}</dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-muted-foreground">광고접수 DB / 단가</dt>
                            <dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{numberFormatter.format(project.adLeads)}건</dd>
                            <dd className="mt-0.5 text-xs tabular-nums text-muted-foreground">단가 {won(project.adLeadCost)}</dd>
                          </div>
                        </dl>
                      </Link>
                    ))}
                  </div>
                ) : <EmptyState>현재 진행 중인 외부 마케팅 강의가 없습니다.</EmptyState>}
              </DashboardSection>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden border-slate-200 bg-white py-0 shadow-sm">
            <SectionHeader title="출장보고" href="/services/business-trip-reports" />
            <CardContent className="p-4 sm:p-5">
              <DashboardSection data={data.businessTrips} label="출장보고">
                {(businessTrips) => (
                  <Link href="/services/business-trip-reports" className="group flex min-h-36 items-center gap-4 rounded-xl border border-slate-200 p-5 transition-colors hover:border-rose-300 hover:bg-rose-50/40">
                    <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-700">
                      <PlaneTakeoff className="size-6" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-muted-foreground">지급해야 할 출장 비용</p>
                      {businessTrips.unpaidCount ? (
                        <>
                          <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{numberFormatter.format(businessTrips.unpaidCost)}원</p>
                          <p className="mt-1 text-sm text-rose-700">미지급 출장보고 {numberFormatter.format(businessTrips.unpaidCount)}건</p>
                        </>
                      ) : (
                        <>
                          <p className="mt-1 text-xl font-semibold text-emerald-700">지급할 비용 없음</p>
                          <p className="mt-1 text-sm text-muted-foreground">등록된 출장 비용이 모두 지급됐습니다.</p>
                        </>
                      )}
                    </div>
                    <ArrowRight className="size-5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-rose-700" aria-hidden="true" />
                  </Link>
                )}
              </DashboardSection>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
