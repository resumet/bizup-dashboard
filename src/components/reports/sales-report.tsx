import { COURSE_STATUS_LABELS, isCourseStatus } from "@/lib/course-operations/course-status";
import { formatWebinarDate } from "@/lib/course-operations/webinar-proximity";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { calculateSalesMetrics, type SalesReportRow } from "@/lib/reports/sales-metrics";

type Metrics = ReturnType<typeof calculateSalesMetrics>;
type Metric = keyof Metrics;
type Course = SalesReportRow["course"];
type CourseDetails = Omit<SalesReportRow, "metrics"> & { metrics: Metrics };

const fields = {
  freeStudents: ["무료 수강생 수", "명"],
  revenue: ["총 매출금액", "원"],
  paidStudents: ["유료 결제자 수", "명"],
  liveAttendees: ["라이브 참여자(최대 동시)", "명"],
  adSpend: ["광고비", "원"],
  appearanceFee: ["유튜브 출연료", "원"],
  rsFee: ["RS 비용", "원"],
  totalSpend: ["총 투입비", "원"],
  adLeads: ["광고 DB", "건"],
  landingLeads: ["랜딩 DB", "건"],
  chatMembers: ["단톡방 인원수", "명"],
  adLeadCost: ["광고 DB 단가", "원"],
  landingLeadCost: ["랜딩 DB 단가", "원"],
  chatMemberCost: ["단톡방 1인당 단가", "원"],
  adLivePercent: ["광고 DB 대비", "%"],
  landingLivePercent: ["랜딩 DB 대비", "%"],
  chatLivePercent: ["단톡방 대비", "%"],
  revenueToSpendPercent: ["투입비 대비 매출", "%"],
} as const satisfies Record<Metric, readonly [string, string]>;

const groups = [
  { label: "수강 및 매출", keys: ["freeStudents", "revenue", "paidStudents", "liveAttendees"] },
  { label: "집행 비용", keys: ["adSpend", "appearanceFee", "rsFee"] },
  { label: "유입 규모", keys: ["adLeads", "landingLeads", "chatMembers"] },
  { label: "유입 단가", keys: ["adLeadCost", "landingLeadCost", "chatMemberCost"] },
  { label: "라이브 참여율", keys: ["adLivePercent", "landingLivePercent", "chatLivePercent"] },
  { label: "매출 효율", keys: ["revenueToSpendPercent"] },
] as const satisfies readonly { label: string; keys: readonly Metric[] }[];

const columns = groups.flatMap<Metric>(group => group.keys);
const counts = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const percentages = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });

function metricText(metrics: Metrics, key: Metric) {
  const value = metrics[key];
  if (value === null) return "—";
  const unit = fields[key][1];
  return `${(unit === "%" ? percentages : counts).format(value)}${unit}`;
}

function courseAnchor(course: Course) {
  return `sales-course-${course.id}`;
}

function CourseFigures({ title, keys, metrics, adSpendSource }: {
  title: string; keys: readonly Metric[]; metrics: Metrics; adSpendSource?: SalesReportRow["adSpendSource"];
}) {
  return (
    <div className="min-w-0 rounded-lg border px-4 py-3">
      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
      <dl className="divide-y divide-border/60 text-sm">
        {keys.map(key => (
          <div key={key} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-muted-foreground">
              {fields[key][0]}
              {key === "adSpend" && adSpendSource && <span className="ml-1.5 text-xs">({adSpendSource})</span>}
            </dt>
            <dd className="shrink-0 font-medium tabular-nums">{metricText(metrics, key)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CourseDetail({ course, metrics, adSpendSource, landingLeadsSource }: CourseDetails) {
  const labelId = `${courseAnchor(course)}-title`;
  return (
    <article id={courseAnchor(course)} aria-labelledby={labelId} className="min-w-0 scroll-mt-36 space-y-4 rounded-xl border bg-card p-4 sm:p-5 lg:scroll-mt-20">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h3 id={labelId} className="text-lg font-semibold tracking-tight">{course.name}</h3>
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <div><dt className="sr-only">강사</dt><dd>{course.instructor_name || "강사 미정"}</dd></div>
          <div><dt className="sr-only">기수</dt><dd>{formatDashboardCohort(course.cohort)}</dd></div>
          <div><dt className="sr-only">진행 상태</dt><dd>{isCourseStatus(course.status) ? COURSE_STATUS_LABELS[course.status] : "상태 미정"}</dd></div>
          <div className="flex gap-1.5"><dt>웨비나</dt><dd>{formatWebinarDate(course.free_webinar_at)}</dd></div>
        </dl>
      </header>
      <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.55fr]">
        <CourseFigures title="수강 및 매출" keys={groups[0].keys} metrics={metrics} />
        <CourseFigures title="집행 비용" keys={[...groups[1].keys, "totalSpend"]} metrics={metrics} adSpendSource={adSpendSource} />
        <div className="min-w-0 rounded-lg border px-4 py-3 md:col-span-2 xl:col-span-1">
          <h4 className="mb-2 text-sm font-semibold">유입별 단가와 라이브 참여율</h4>
          <div role="region" tabIndex={0} aria-label={`${course.name} 유입별 실적`} className="overflow-x-auto focus-visible:outline-ring">
            <table className="w-full min-w-max text-right text-sm tabular-nums">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-1.5 pr-3 text-left font-medium">유입 경로</th>
                  <th scope="col" className="py-1.5 pl-3 font-medium">규모</th>
                  <th scope="col" className="py-1.5 pl-3 font-medium">단가</th>
                  <th scope="col" className="py-1.5 pl-3 font-medium">참여율</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {([
                  ["광고 DB", "adLeads", "adLeadCost", "adLivePercent"],
                  ["랜딩 DB", "landingLeads", "landingLeadCost", "landingLivePercent"],
                  ["단톡방", "chatMembers", "chatMemberCost", "chatLivePercent"],
                ] as const).map(([name, count, cost, rate]) => (
                  <tr key={count}>
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                      {name}
                      {count === "landingLeads" && landingLeadsSource && <span className="block text-xs text-muted-foreground">({landingLeadsSource})</span>}
                    </th>
                    {[count, cost, rate].map(key => <td key={key} className="py-1.5 pl-3">{metricText(metrics, key)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <dl className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg bg-muted/55 px-4 py-3 text-sm">
        <dt className="font-semibold">투입비 대비 매출</dt>
        <dd className="font-semibold tabular-nums">{metricText(metrics, "revenueToSpendPercent")}</dd>
        <dd className="ml-auto text-muted-foreground">매출 {metricText(metrics, "revenue")} ÷ 총 투입비 {metricText(metrics, "totalSpend")} × 100</dd>
      </dl>
    </article>
  );
}

export function SalesReport({ rows }: { rows: readonly SalesReportRow[] }) {
  if (!rows.length) {
    return <p className="rounded-xl border border-dashed px-5 py-12 text-center text-sm text-muted-foreground">아직 완료된 강의가 없습니다.</p>;
  }
  const courses = rows.map(row => ({ ...row, metrics: calculateSalesMetrics(row.metrics) }));
  return (
    <div className="min-w-0 space-y-8">
      <section aria-labelledby="sales-comparison" className="min-w-0 space-y-3">
        <div role="region" aria-labelledby="sales-comparison" tabIndex={0} className="relative max-h-[70dvh] overflow-auto rounded-xl border bg-card focus-visible:outline-ring">
          <table className="w-full min-w-max border-separate border-spacing-0 text-sm tabular-nums">
            <caption id="sales-comparison" className="sr-only">강의별 매출 비교</caption>
            <colgroup span={1} />
            {groups.map(group => <colgroup key={group.label} span={group.keys.length} />)}
            <thead className="sticky top-0 z-20 bg-card">
              <tr className="bg-muted">
                <th rowSpan={2} scope="col" className="sticky left-0 z-10 border-r border-b bg-muted p-3 text-left font-semibold">강의</th>
                {groups.map(group => (
                  <th key={group.label} scope="colgroup" colSpan={group.keys.length} className="border-b border-l px-3 py-2 text-center font-semibold">{group.label}</th>
                ))}
              </tr>
              <tr className="bg-muted/40 text-muted-foreground">
                {columns.map(key => <th key={key} scope="col" className="border-b px-3 py-2 text-right font-medium">{fields[key][0]}</th>)}
              </tr>
            </thead>
            <tbody>
              {courses.map(({ course, metrics }) => (
                <tr key={course.id} className="group">
                  <th scope="row" className="sticky left-0 z-10 w-36 max-w-36 border-r border-b bg-card px-3 py-2.5 text-left group-last:border-b-0 sm:w-56 sm:max-w-56">
                    <a href={`#${courseAnchor(course)}`} className="group/link block">
                      <span className="font-medium text-primary underline decoration-primary/40 underline-offset-4 group-hover/link:decoration-current">
                        {course.instructor_name?.trim() || "강사 미정"} · {formatDashboardCohort(course.cohort)}
                      </span>
                      <span title={course.name} className="mt-1 block truncate text-xs font-normal text-muted-foreground">{course.name}</span>
                    </a>
                  </th>
                  {columns.map(key => (
                    <td key={key} className="border-b px-3 py-2.5 text-right whitespace-nowrap group-last:border-b-0">{metricText(metrics, key)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="rounded-lg border px-4 py-2.5 text-sm">
          <summary className="w-fit cursor-pointer font-medium">집계 기준</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>무료 수강생 수는 저장된 무료강의 신청 명단의 인원입니다.</li>
            <li>총 매출은 해당 기수의 결제금액에서 환불액을 뺀 금액입니다. 유료 결제자는 전액 환불자를 제외하고 같은 사람의 여러 결제를 한 명으로 셉니다. 연락처로 중복을 확인할 수 없으면 인원은 ‘—’로 표시합니다.</li>
            <li>광고비는 구글·메타의 일별 집행액을 합산합니다. 일별 기록이 없으면 확정 정산서의 구글·메타 광고비를 사용하고, 정산 전이면 지급 완료된 정산 대상 광고비를 사용합니다.</li>
            <li>유튜브 출연료와 RS 비용도 확정 정산서의 금액을 우선하며, 확정 전에는 지급 완료된 정산 대상 비용을 사용합니다.</li>
            <li>광고 DB는 구글·메타 광고 DB의 합계입니다. 랜딩 DB는 두 광고를 통한 랜딩 접수 건수이며, 일별 광고 성과가 없으면 저장된 무료 신청 명단에서 광고 유입으로 분류된 건수를 사용합니다.</li>
            <li>단톡방 인원수는 웨비나 최종 인원이며, 최종 인원이 없으면 광고 성과에 가장 최근 입력한 누적 인원을 사용합니다.</li>
            <li>라이브 참여자는 웨비나 최대 동시 시청자 수입니다. 참여율은 이 수를 각 유입 규모로 나눈 백분율입니다.</li>
            <li>유입 단가는 광고비를 각 유입 규모로 나눕니다. 투입비 대비 매출은 총 매출금액을 광고비·유튜브 출연료·RS 비용의 합으로 나눈 백분율입니다.</li>
            <li>자료가 없거나 계산할 수 없는 값은 ‘—’로 표시합니다.</li>
          </ul>
        </details>
      </section>
      <section aria-labelledby="sales-course-details" className="min-w-0 space-y-4">
        <h2 id="sales-course-details" className="text-xl font-semibold tracking-tight">강의별 상세</h2>
        {courses.map(row => <CourseDetail key={row.course.id} {...row} />)}
      </section>
    </div>
  );
}
