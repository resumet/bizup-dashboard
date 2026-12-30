"use client";

import { EncoreCourseChip } from "@/components/course-operations/encore-course-chip";
import { BulkPayerUpdate } from "./bulk-payer-update";
import Image from "next/image";
import { ChatAudienceNotice } from "@/components/ad-performance/chat-audience-notice";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, Grid2X2, List, Plus } from "lucide-react";
import { CourseListCalendar } from "@/components/course-operations/course-list-calendar";
import { CourseManagementMenu } from "@/components/course-operations/course-management-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CourseListItem, CourseYoutubeAppearanceSummary } from "@/lib/course-operations/types";
import type { CourseSettlementOverview } from "@/lib/course-settlements/preliminary-server";
import { courseBannerUrl } from "@/lib/course-operations/banner";
import { COURSE_LIST_COLLAPSIBLE_STATUS_ORDER, COURSE_LIST_INITIAL_OPEN_STATUSES, formatCourseWbsProgress } from "@/lib/course-operations/course-list-display";
import { COURSE_STATUS_LABELS, type ActiveCourseStatus, type CourseStatus } from "@/lib/course-operations/course-status";
import { formatWebinarCountdownLabel, sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { COURSE_PAGE_LINKS } from "@/lib/course-operations/course-page-links";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { formatDashboardCohort, formatDashboardWebinarDate } from "@/lib/dashboard/course-metadata";

type ViewMode = "cards" | "list" | "calendar";
type CollapsibleCourseStatus = Exclude<CourseStatus, ActiveCourseStatus>;
const number = new Intl.NumberFormat("ko-KR");
const monthColors = [
  "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  "bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200",
  "bg-lime-100 text-lime-900 dark:bg-lime-950 dark:text-lime-200",
  "bg-cyan-100 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200",
  "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
  "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  "bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-950 dark:text-fuchsia-200",
  "bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200",
];

function formatAdLeadCost(value: number | null) {
  return value === null ? "—" : `${number.format(Math.round(value))}원`;
}

function formatCourseListWebinarDate(value: string) {
  if (Number.isNaN(Date.parse(value))) return "날짜 미정";
  return formatDashboardWebinarDate(value);
}

function CourseSectionHeading({ title, count }: { title: string; count: number }) {
  return <div className="mb-4 flex items-baseline justify-between gap-3">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    <span className="text-sm tabular-nums text-muted-foreground">{count.toLocaleString("ko-KR")}개</span>
  </div>;
}

function PaymentChip({course, month = false}: {course: CourseListItem; month?: boolean}) {
  const paid = course.instructor_settled;
  const value = course.payoutMonth;
  const source = course.payoutMonthSource;
  const note = source === "recorded" ? "완료 체크 기준" : source === "estimated" ? "종료일 추산" : "";
  const title = source === "ledger" ? "장부 지급월" : paid ? "지급월" : "지급 예정월";
  return <span className="inline-flex flex-col items-center gap-1">
    <Badge variant="outline" title={month && value ? `${title} ${value} ${note}` : undefined}
      className={paid ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200"}>
      {month ? value ? `(${Number(value.slice(5))}월)` : "(미확인)" : paid ? "(완료)" : "(미지급)"}
    </Badge>
    {month && note && <span className="whitespace-nowrap text-[11px] text-muted-foreground">{note}</span>}
  </span>;
}

function CourseMetadata({ course, today, separate = false }: { course: CourseListItem; today: string; separate?: boolean }) {
  return <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
    <span>{course.instructor_name || "강사 미지정"} | {formatDashboardCohort(course.cohort)} | {formatWebinarCountdownLabel(course.free_webinar_at, today) || "일정 미정"}</span>
    {!separate && course.instructor_settled && (
      <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
        강의료 정산완료
      </Badge>
    )}
  </div>;
}

function CoursePageLinkCount({ filled }: { filled: number }) {
  return <Badge variant="outline" className={filled === COURSE_PAGE_LINKS.length
    ? "border-green-300 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950 dark:text-green-200"
    : "border-red-200 bg-red-100 text-red-900"}>
    {filled}/{COURSE_PAGE_LINKS.length.toLocaleString("ko-KR")}
  </Badge>;
}

type SettlementState = { settlements?: Record<string, CourseSettlementOverview | null>; error?: string };

const SETTLEMENT_FIELDS = [
  { key: "paymentCount", label: "결제건수", unit: "건" },
  { key: "sales", label: "매출", unit: "원" },
  { key: "cost", label: "비용", unit: "원" },
  { key: "instructorSettlement", label: "강사정산금액", unit: "원" },
  { key: "companySettlement", label: "회사정산금액", unit: "원" },
] as const satisfies readonly { key: keyof CourseSettlementOverview; label: string; unit: string }[];

function formatSettlementValue(state: SettlementState, courseId: string, field: (typeof SETTLEMENT_FIELDS)[number]) {
  if (state.error) return "—";
  if (!state.settlements) return "…";
  const overview = state.settlements[courseId];
  if (!overview) return "—";
  return `${number.format(Math.round(overview[field.key]))}${field.unit}`;
}

function CourseActionsMenu({ course }: { course: CourseListItem }) {
  return <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm" aria-label={`${course.name} 관리 메뉴`}>관리<ChevronDown aria-hidden="true" /></Button></DropdownMenuTrigger><CourseManagementMenu courseId={course.id} /></DropdownMenu>;
}

function CourseCards({ courses, todayKoreaDate, subdued = false, settlement }: {
  courses: CourseListItem[];
  todayKoreaDate: string;
  subdued?: boolean;
  settlement?: SettlementState;
}) {
  if (!courses.length) return <div className="rounded-xl border border-dashed bg-background px-5 py-10 text-center text-sm text-muted-foreground">표시할 강의가 없습니다.</div>;
  return <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{courses.map((course, index) => (
    <Card key={course.id} className={`relative gap-0 overflow-hidden py-0 shadow-none transition-colors hover:ring-foreground/20 ${subdued ? "bg-muted/30" : ""}`}>
      <div className="absolute right-2 top-2 z-10">
        <CourseActionsMenu course={course} />
      </div>
      {course.banner_image_path ? <Link href={`/services/course-operations/${course.id}`} className={`relative block aspect-video overflow-hidden border-b bg-muted ${subdued ? "grayscale-[35%]" : ""}`} aria-label={`${course.name} 강의 배너로 상세보기`}>
        <Image src={courseBannerUrl(course.id, course.updated_at)} alt={`${course.name} 배너`} fill unoptimized loading={index < 2 && !subdued ? "eager" : "lazy"} priority={index < 2 && !subdued} sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw" className="object-cover" />
      </Link> : null}
      <CardHeader className="gap-2 px-5 py-5 pr-24">
        <CardTitle className="line-clamp-2 text-lg leading-7" title={course.name}>
          <Link href={`/services/course-operations/${course.id}`} className="underline-offset-4 hover:underline">
            <EncoreCourseChip status={course.status} />{course.name}
          </Link>
        </CardTitle>
        <CourseMetadata course={course} today={todayKoreaDate} />
      </CardHeader>
      <div className="px-5"><ChatAudienceNotice message={course.chatAudienceAlert} /></div>
      <dl className="mt-auto grid grid-cols-2 border-t text-sm">
        <div className="border-b px-5 py-4">
          <dt className="text-xs text-muted-foreground">신청자DB숫자</dt>
          <dd className="mt-1 font-medium tabular-nums">{course.free_applicant_count == null ? "—" : number.format(course.free_applicant_count)}</dd>
        </div>
        <div className="border-b border-l px-5 py-4">
          <dt className="text-xs text-muted-foreground">카톡방 인원</dt>
          <dd className="mt-1 font-medium tabular-nums">{course.chatRoomMembers == null ? "—" : number.format(course.chatRoomMembers)}</dd>
        </div>
        {settlement ? <>
          <div className="col-span-2 border-b px-5 py-4">
            <dt className="text-xs text-muted-foreground">웨비나 날짜</dt>
            <dd className="mt-1 font-medium tabular-nums">{formatCourseListWebinarDate(course.free_webinar_at)}</dd>
          </div>
          {SETTLEMENT_FIELDS.map((field, index) => <div key={field.key} className={`px-5 py-4 ${index % 2 ? "border-l" : ""} ${index < SETTLEMENT_FIELDS.length - 1 ? "border-b" : "col-span-2"}`}>
            <dt className="text-xs text-muted-foreground">{field.label}</dt>
            <dd className="mt-1 font-medium tabular-nums">{formatSettlementValue(settlement, course.id, field)}</dd>
          </div>)}
        </> : <>
          <div className="border-b px-5 py-4">
            <dt className="text-xs text-muted-foreground">강의 페이지 링크</dt>
            <dd className="mt-1"><CoursePageLinkCount filled={course.course_page_link_count} /></dd>
          </div>
          <div className="border-b border-l px-5 py-4">
            <dt className="text-xs text-muted-foreground">웨비나 날짜</dt>
            <dd className="mt-1 font-medium tabular-nums">{formatCourseListWebinarDate(course.free_webinar_at)}</dd>
          </div>
          <div className="col-span-2 px-5 py-4">
            <dt className="text-xs text-muted-foreground">WBS 일정</dt>
            <dd className={`mt-1 font-medium tabular-nums ${course.wbs_overdue_item_count > 0 ? "text-destructive" : ""}`}>
              {formatCourseWbsProgress(course.wbs_overdue_item_count, course.wbs_total_item_count)}
            </dd>
          </div>
        </>}
        {!subdued ? <div className="col-span-2 grid grid-cols-2 border-t text-sm">
          <div className="px-5 py-4">
            <dt className="text-xs text-muted-foreground">광고접수 DB 단가</dt>
            <dd className="mt-1 font-medium tabular-nums">G : {formatAdLeadCost(course.google_ad_lead_cost)}</dd>
          </div>
          <div className="border-l px-5 py-4">
            <dt className="sr-only">Meta 광고접수 DB 단가</dt>
            <dd className="mt-1 font-medium tabular-nums">M : {formatAdLeadCost(course.meta_ad_lead_cost)}</dd>
          </div>
        </div> : null}
      </dl>
    </Card>
  ))}</div>;
}

function CourseStatusSection({
  title,
  count,
  open,
  onToggle,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t pt-5" aria-label={`${title} 강의`}>
      <Button
        type="button"
        variant="ghost"
        className="mb-4 h-auto w-full justify-between gap-3 px-0 text-left text-lg font-semibold tracking-tight hover:bg-transparent"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span>{title}</span>
        <span className="ml-auto text-sm font-normal tabular-nums text-muted-foreground">{count.toLocaleString("ko-KR")}개</span>
        <ChevronDown className={`text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </Button>
      {open ? children : null}
    </section>
  );
}

function CourseTable({ courses, todayKoreaDate, subdued = false, settlement }: {
  courses: CourseListItem[];
  todayKoreaDate: string;
  subdued?: boolean;
  settlement?: SettlementState;
}) {
  if (!courses.length) return <div className="rounded-xl border border-dashed bg-background px-5 py-10 text-center text-sm text-muted-foreground">표시할 강의가 없습니다.</div>;
  return <Card className={`gap-0 overflow-hidden py-0 shadow-none ${subdued ? "bg-muted/30" : ""}`}>
    <Table>
      <TableHeader><TableRow><TableHead>강의명</TableHead><TableHead>웨비나 날짜</TableHead>{settlement ? null : <><TableHead>강의 페이지 링크</TableHead><TableHead>WBS 일정</TableHead><TableHead className="text-right">유튜브 출연 확정</TableHead></>}<TableHead className="text-right">신청자DB숫자</TableHead><TableHead className="text-right">카톡방 인원</TableHead>{!subdued ? <TableHead>광고접수 DB 단가</TableHead> : null}{settlement ? SETTLEMENT_FIELDS.map(field => <TableHead key={field.key} className="text-right">{field.label}</TableHead>) : null}{settlement && <><TableHead className="text-center">지급 상태</TableHead><TableHead className="text-center">지급월</TableHead></>}<TableHead className="text-right">관리</TableHead></TableRow></TableHeader>
      <TableBody>{courses.map((course) => <TableRow key={course.id} className={subdued ? "text-muted-foreground" : ""}>
        <TableCell>
          <Link href={`/services/course-operations/${course.id}`} className="font-medium hover:underline"><EncoreCourseChip status={course.status} />{course.name}</Link>
          <CourseMetadata course={course} today={todayKoreaDate} separate={!!settlement} />
          <ChatAudienceNotice message={course.chatAudienceAlert} />
        </TableCell>
        <TableCell>{formatCourseListWebinarDate(course.free_webinar_at)}</TableCell>
        {settlement ? null : <>
          <TableCell>
            <CoursePageLinkCount filled={course.course_page_link_count} />
          </TableCell>
          <TableCell>
            <Badge variant={course.wbs_overdue_item_count > 0 ? "destructive" : "secondary"}>
              {formatCourseWbsProgress(course.wbs_overdue_item_count, course.wbs_total_item_count)}
            </Badge>
          </TableCell>
          <TableCell className="text-right"><YoutubeAppearanceDialog courseId={course.id} count={course.youtube_confirmed_count} appearances={course.youtube_appearances ?? []} /></TableCell>
        </>}
        <TableCell className="text-right tabular-nums">{course.free_applicant_count == null ? "—" : number.format(course.free_applicant_count)}</TableCell>
        <TableCell className="text-right tabular-nums">{course.chatRoomMembers == null ? "—" : number.format(course.chatRoomMembers)}</TableCell>
        {!subdued ? <TableCell className="text-xs tabular-nums">
          <div>G : {formatAdLeadCost(course.google_ad_lead_cost)}</div>
          <div className="mt-1">M : {formatAdLeadCost(course.meta_ad_lead_cost)}</div>
        </TableCell> : null}
        {settlement ? SETTLEMENT_FIELDS.map(field => <TableCell key={field.key} className="text-right tabular-nums">{formatSettlementValue(settlement, course.id, field)}</TableCell>) : null}
        {settlement && <>
          <TableCell className="text-center"><PaymentChip course={course} /></TableCell>
          <TableCell className="text-center"><PaymentChip course={course} month /></TableCell>
        </>}
        <TableCell className="text-right"><CourseActionsMenu course={course} /></TableCell>
      </TableRow>)}</TableBody>
    </Table>
  </Card>;
}

function YoutubeAppearanceDialog({ courseId, count, appearances }: { courseId: string; count: number; appearances: CourseYoutubeAppearanceSummary[] }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ appearances: CourseYoutubeAppearanceSummary[]; loading: boolean; error: string }>(() => ({ appearances, loading: false, error: "" }));
  const [savingFilmingId, setSavingFilmingId] = useState<string | null>(null);
  useEffect(() => {
    setState(previous => ({ ...previous, appearances }));
  }, [appearances]);
  const sections = [
    { status: "confirmed", label: "출연 확정" },
    { status: "requested", label: "보류·검토중" },
    { status: "declined", label: "취소·출연 불가" },
  ];
  async function saveFilming(row: CourseYoutubeAppearanceSummary, completed: boolean) {
    setSavingFilmingId(row.id);
    try {
      const response = await fetch(`/api/youtube-management/${encodeURIComponent(courseId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "filmingCompleted", id: row.id, revision: row.revision, filmingCompleted: completed }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "촬영 상태를 저장하지 못했습니다.");
      setState(previous => ({ ...previous, appearances: previous.appearances.map(item => item.id === row.id ? { ...item, revision: result.revision, filming_completed: result.filming_completed } : item) }));
      toast("촬영 상태를 저장했습니다.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "촬영 상태를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setSavingFilmingId(null);
    }
  }
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><button type="button" className="rounded-md px-2 py-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring" aria-label={`유튜브 출연 확정 ${count}개, 상태 및 메모 보기`}>{number.format(count)}개</button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>유튜브 출연 현황</DialogTitle></DialogHeader>
      <div className="flex justify-end">
        <Button asChild size="sm" variant="outline"><Link href={`/services/youtube-management/${encodeURIComponent(courseId)}`}>유튜브 관리 바로가기</Link></Button>
      </div>
      {state.loading ? <p role="status">출연 현황을 불러오는 중입니다.</p> : state.error ? <p role="alert" className="text-destructive">{state.error}</p> : sections.map(section => {
        const rows = state.appearances.filter(row => row.request_status === section.status);
        return <section key={section.status} className="space-y-2 border-t pt-3">
          <h3 className="font-semibold">{section.label} · {number.format(rows.length)}개</h3>
          {rows.length ? <div className="overflow-x-auto rounded-lg border"><Table>
            <TableHeader><TableRow><TableHead>채널이름</TableHead><TableHead>촬영상태</TableHead><TableHead className="text-right">출연료</TableHead><TableHead className="text-right">RS비율</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map(row => <TableRow key={row.id}>
              <TableCell className="min-w-40 whitespace-normal"><div className="font-medium">{row.channel_name}</div><div className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{row.note?.trim() || "메모 없음"}</div></TableCell>
              <TableCell className="whitespace-nowrap">
                <button type="button" disabled={savingFilmingId === row.id || row.request_status !== "confirmed"} onClick={() => void saveFilming(row, !row.filming_completed)} className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150 ease-out active:scale-95 motion-reduce:transition-none disabled:opacity-50 ${row.filming_completed ? "border-blue-500 bg-blue-100 text-blue-800 hover:bg-blue-200" : "border-red-500 bg-red-50 text-red-700 hover:bg-red-100"}`}>
                  {row.filming_completed ? "완료" : "미촬영"}
                </button>
              </TableCell>
              <TableCell className="text-right tabular-nums">{row.appearance_fee === null ? "—" : `${number.format(row.appearance_fee)}원`}</TableCell>
              <TableCell className="text-right tabular-nums">{row.rs_percent === null ? "—" : `${number.format(row.rs_percent)}%`}</TableCell>
            </TableRow>)}</TableBody>
          </Table></div> : <p className="text-sm text-muted-foreground">등록된 채널이 없습니다.</p>}
        </section>;
      })}
    </DialogContent>
  </Dialog>;
}

async function fetchCoursesByStatus(status: CollapsibleCourseStatus): Promise<CourseListItem[]> {
  const response = await fetch(`/api/course-operations/list?status=${status}`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok || !Array.isArray(body.courses)) throw new Error(body.message || "강의 목록을 불러오지 못했습니다.");
  return body.courses;
}

async function fetchCompletedSettlements(): Promise<Record<string, CourseSettlementOverview | null>> {
  const response = await fetch("/api/course-operations/list/settlements", { cache: "no-store" });
  const body = await response.json();
  if (!response.ok || !body.settlements) throw new Error(body.message || "정산 금액을 불러오지 못했습니다.");
  return body.settlements;
}

function useCompletedSettlements(enabled: boolean, revision: unknown) {
  const [state, setState] = useState<SettlementState & { for?: unknown; attempt?: number }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchCompletedSettlements()
      .then(settlements => { if (active) setState({ settlements, for: revision, attempt }); })
      .catch(caught => {
        if (active) setState({ error: caught instanceof Error ? caught.message : "정산 금액을 불러오지 못했습니다.", for: revision, attempt });
      });
    return () => { active = false; };
  }, [enabled, revision, attempt]);
  const current: SettlementState = state.for === revision && state.attempt === attempt ? state : {};
  return { state: current, retry: () => setAttempt(value => value + 1) };
}

type CourseGroupResult = { courses?: CourseListItem[]; error?: string };
type StatusCounts = Record<CourseStatus, number>;

function useCourseGroups(statusCounts: StatusCounts) {
  // router.refresh supplies a new counts object after a status change or deletion.
  const requestedFor = useRef<Partial<Record<CollapsibleCourseStatus, StatusCounts>>>({});
  const [groups, setGroups] = useState<Partial<Record<CollapsibleCourseStatus, CourseGroupResult & { counts: StatusCounts }>>>({});
  const load = useCallback((status: CollapsibleCourseStatus) => {
    if (requestedFor.current[status] === statusCounts) return;
    requestedFor.current[status] = statusCounts;
    function update(result: CourseGroupResult) {
      if (requestedFor.current[status] === statusCounts) {
        setGroups(previous => ({ ...previous, [status]: { counts: statusCounts, ...result } }));
      }
    }
    update({});
    void fetchCoursesByStatus(status).then(courses => {
      update({ courses });
    }).catch(caught => {
      if (requestedFor.current[status] !== statusCounts) return;
      update({ error: caught instanceof Error ? caught.message : "강의 목록을 불러오지 못했습니다." });
      delete requestedFor.current[status];
    });
  }, [statusCounts]);

  function resultFor(status: CollapsibleCourseStatus) {
    const group = groups[status];
    return group?.counts === statusCounts ? group : undefined;
  }
  return { load, resultFor };
}

function CollapsibleCourseSection({ status, count, current, load, viewMode, todayKoreaDate }: {
  status: CollapsibleCourseStatus;
  count: number;
  current?: CourseGroupResult;
  load: (status: CollapsibleCourseStatus) => void;
  viewMode: ViewMode;
  todayKoreaDate: string;
}) {
  const [open, setOpen] = useState<boolean>(COURSE_LIST_INITIAL_OPEN_STATUSES[status]);
  const needed = open || (status === "preparing" && viewMode === "calendar");
  useEffect(() => {
    if (needed) load(status);
  }, [needed, status, load]);
  const isCompleted = status === "completed";
  // Refetch whenever the course group itself reloads (status change, deletion, etc.).
  const { state: settlement, retry: retrySettlement } = useCompletedSettlements(isCompleted && open, current?.courses);
  const settlementProps = isCompleted ? { settlement } : {};

  return (
    <CourseStatusSection title={COURSE_STATUS_LABELS[status]} count={current?.courses?.length ?? count} open={open} onToggle={() => setOpen(!open)}>
      {current?.error ? (
        <div role="alert" className="flex items-center gap-3 text-sm">
          <span className="text-destructive">{current.error}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => load(status)}>다시 시도</Button>
        </div>
      ) : current?.courses ? (<>
        {isCompleted && settlement.error ? <div role="alert" className="mb-3 flex items-center gap-3 text-sm">
          <span className="text-destructive">{settlement.error}</span>
          <Button type="button" size="sm" variant="outline" onClick={retrySettlement}>다시 시도</Button>
        </div> : null}
        {viewMode === "cards"
          ? <CourseCards courses={current.courses} todayKoreaDate={todayKoreaDate} subdued={status !== "preparing"} {...settlementProps} />
          : <CourseTable courses={current.courses} todayKoreaDate={todayKoreaDate} subdued={status !== "preparing"} {...settlementProps} />}
      </>) : <p role="status" className="text-sm text-muted-foreground">강의 목록을 불러오는 중입니다.</p>}
    </CourseStatusSection>
  );
}

export function CourseOperationsList({
  ongoingCourses,
  statusCounts,
  todayKoreaDate,
}: {
  ongoingCourses: CourseListItem[];
  statusCounts: Record<CourseStatus, number>;
  todayKoreaDate: string;
}) {
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null);
  const { load, resultFor } = useCourseGroups(statusCounts);
  const preparing = resultFor("preparing");
  const preparingCourses = preparing?.courses;
  const isCalendar = viewMode === "calendar";
  useEffect(() => {
    if (selectedMonth) load("preparing");
  }, [load, selectedMonth]);
  const courses = useMemo(() => {
    if ((!isCalendar && !selectedMonth) || !preparingCourses?.length) return ongoingCourses;
    // A course can change status between the initial page and the preparing group request.
    const byId = new Map(ongoingCourses.map(course => [course.id, course]));
    for (const course of preparingCourses) byId.set(course.id, course);
    return sortByNearestWebinar([...byId.values()], todayKoreaDate);
  }, [isCalendar, ongoingCourses, preparingCourses, selectedMonth, todayKoreaDate]);
  const byMonth = useMemo(() => {
    const groups = new Map<string, CourseListItem[]>();
    for (const course of courses) {
      const month = course.free_webinar_at && toKoreaDate(course.free_webinar_at).slice(0, 7);
      if (!month) continue;
      const group = groups.get(month);
      if (group) group.push(course);
      else groups.set(month, [course]);
    }
    return groups;
  }, [courses]);
  const months = Array.from(byMonth.keys()).sort();
  const showYear = months[0]?.slice(0, 4) !== months.at(-1)?.slice(0, 4);
  const activeMonth = selectedMonth && byMonth.has(selectedMonth) ? selectedMonth : null;
  const visibleCourses = activeMonth ? byMonth.get(activeMonth)! : courses;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <div className="inline-flex self-start rounded-lg bg-muted/60 p-1 sm:self-auto" aria-label="강의 목록 보기 방식">
          <Button
            type="button"
            variant={viewMode === "cards" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setViewMode("cards")}
            aria-pressed={viewMode === "cards"}
          >
            <Grid2X2 />
            카드
          </Button>
          <Button
            type="button"
            variant={viewMode === "list" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setViewMode("list")}
            aria-pressed={viewMode === "list"}
          >
            <List />
            리스트
          </Button>
          <Button
            type="button"
            variant={viewMode === "calendar" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setViewMode("calendar")}
            aria-pressed={viewMode === "calendar"}
          >
            <CalendarDays />
            캘린더
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
        <Button asChild className="min-h-10">
          <Link href="/services/course-operations/new">
            <Plus />새 강의 만들기
          </Link>
        </Button>
        <BulkPayerUpdate ongoing={ongoingCourses} today={todayKoreaDate} loadGroup={fetchCoursesByStatus} />
        </div>
      </div>

      <div className="space-y-10">
        <section aria-label={isCalendar ? "진행·준비중 강의 일정" : "진행 강의"}>
          <CourseSectionHeading title={isCalendar ? "진행·준비중" : "진행"} count={visibleCourses.length} />
          {months.length > 0 && <div role="group" aria-label="웨비나 진행 월" className="mb-4 flex flex-wrap gap-2">
            {months.map(key => {
              const month = Number(key.slice(5));
              const fullLabel = `${key.slice(0, 4)}년 ${month}월`;
              const selected = activeMonth === key;
              return <button key={key} type="button" aria-label={fullLabel} title={fullLabel} aria-pressed={selected}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-3 text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:ring-2 aria-pressed:ring-current ${monthColors[month - 1]}`}
                onClick={() => { setSelectedMonth(selected ? null : key); setCalendarMonth(null); }}>
                {selected && <Check aria-hidden="true" className="size-3.5" />}{showYear ? fullLabel : `${month}월`}
              </button>;
            })}
          </div>}
          {viewMode === "cards" && <CourseCards courses={visibleCourses} todayKoreaDate={todayKoreaDate} />}
          {viewMode === "list" && <CourseTable courses={visibleCourses} todayKoreaDate={todayKoreaDate} />}
          {isCalendar && !preparingCourses && (preparing?.error
            ? <div role="alert" className="mb-3 flex items-center gap-3 text-sm"><span className="text-destructive">준비중 강의 조회 실패 · {preparing.error}</span><Button type="button" variant="outline" size="sm" onClick={() => load("preparing")}>다시 시도</Button></div>
            : <p role="status" className="mb-3 text-sm text-muted-foreground">준비중 강의 일정을 불러오는 중입니다.</p>)}
          {isCalendar && (visibleCourses.length
            ? <CourseListCalendar courses={visibleCourses} displayedMonth={calendarMonth ?? activeMonth} onNavigate={setCalendarMonth} />
            : preparingCourses && <div className="rounded-xl border border-dashed px-5 py-10 text-center text-sm text-muted-foreground">진행·준비중 강의가 없습니다.</div>)}
        </section>
        {COURSE_LIST_COLLAPSIBLE_STATUS_ORDER.map(status => (
          <CollapsibleCourseSection key={status} status={status} count={statusCounts[status]} current={resultFor(status)} load={load} viewMode={viewMode} todayKoreaDate={todayKoreaDate} />
        ))}
      </div>
    </>
  );
}
