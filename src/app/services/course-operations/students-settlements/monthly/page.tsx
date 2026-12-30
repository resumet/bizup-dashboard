import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hasAdminAccess } from "@/lib/admin/access";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { settlementPeriods } from "@/lib/course-settlements/monthly-flow";
import { loadMonthlyFlow } from "@/lib/course-settlements/monthly-flow-server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const base = "/services/course-operations/students-settlements";
const won = (value: number | null) =>
  value == null ? "—" : value.toLocaleString("ko-KR") + "원";
const table =
  "w-full whitespace-nowrap text-right text-sm [&_th]:bg-muted/50 [&_th]:font-medium [&_th]:text-muted-foreground [&_th]:px-5 [&_th]:py-3 [&_td]:px-5 [&_td]:py-4 [&_tr]:border-t [&_tfoot]:bg-muted/30 [&_tfoot]:font-semibold";

export default async function MonthlyPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  if (!hasAdminAccess(user.email, membership.role)) notFound();
  const current = toKoreaDate(new Date().toISOString()).slice(0, 7);
  const periods = settlementPeriods((await searchParams).month ?? current);
  if (!periods) redirect(base + "/monthly");
  const { month, sales, completionMonth, next } = periods;
  const result = await loadMonthlyFlow(membership.workspace_id, periods).catch(
    (error) => {
      console.error("monthly-flow", error?.code ?? error?.name);
      return null;
    },
  );
  const header = (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Button asChild size="icon" variant="outline">
          <Link href={base} aria-label="수강생 관리 및 정산">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-xl font-bold">월별 통합정산</h1>
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href="/admin/cash-flow">
            일별 자금 흐름
          </Link>
        </Button>
      </div>
      <form key={month} className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="icon">
          <Link prefetch={false} href={"?month=" + sales} aria-label="이전 달">
            <ChevronLeft />
          </Link>
        </Button>
        <input
          type="month"
          name="month"
          aria-label="지급월"
          required
          defaultValue={month}
          className="h-9 rounded-lg border bg-background px-3 text-sm"
        />
        <Button asChild variant="outline" size="icon">
          <Link prefetch={false} href={"?month=" + next} aria-label="다음 달">
            <ChevronRight />
          </Link>
        </Button>
        <Button type="submit">조회</Button>
        <Button asChild variant="outline">
          <Link href={base + "/monthly"}>이번 달</Link>
        </Button>
      </form>
    </header>
  );
  if (!result)
    return (
      <main className="space-y-6 p-6">
        {header}
        <p role="alert">
          정산 자료를 불러오지 못했습니다. 조회를 다시 눌러 주세요.
        </p>
      </main>
    );
  const { nova, payouts, totals } = result;
  const provisional = payouts.some((row) => !row.confirmed) || nova?.calculated;
  return (
    <main className="mx-auto max-w-[1500px] space-y-6 px-4 py-7 tabular-nums lg:px-8">
      {header}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border bg-background p-5">
          <h2 className="text-sm font-semibold">
            노바 입금 예정액 · {sales} 매출
          </h2>
          <p className="my-3 text-2xl font-bold text-blue-700">
            {won(nova?.amount ?? null)}
          </p>
          <p className="text-sm text-muted-foreground">
            {!nova
              ? "정산서 및 주문 매출 없음"
              : nova.estimated
                ? "주문내역 기준 예상액 · 노바 정산서 미등록"
                : nova.calculated
                  ? "정산서 합계 누락 · 계산값 사용"
                  : nova.verified
                    ? "정산서 검증 일치"
                    : "정산서 검증 차이 확인 필요"}
          </p>
        </section>
        <section className="rounded-2xl border bg-background p-5">
          <h2 className="text-sm font-semibold">
            강사 지급액 · {completionMonth} 유료강의 종료
          </h2>
          <p className="my-3 text-2xl font-bold">
            {won(
              totals.missing === payouts.length && payouts.length
                ? null
                : totals.total,
            )}
            {totals.missing > 0 && (
              <span className="ml-2 text-sm text-amber-700">
                미산정 {totals.missing.toLocaleString()}건 제외
              </span>
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            확정 {won(totals.confirmed)} · 예비 {won(totals.estimated)}
          </p>
        </section>
        <section className="rounded-2xl bg-slate-900 p-5 text-white">
          <h2 className="text-sm font-semibold">
            {month}-15 입금액 − 강사 지급액{provisional && " (예상)"}
          </h2>
          <p className="my-3 text-2xl font-bold">{won(totals.difference)}</p>
          <p className="text-sm text-slate-300">
            {totals.difference == null
              ? "입금액과 지급액이 모두 있어야 계산됩니다."
              : "지급 완료 건 포함 · 실제 계좌 잔액과 다를 수 있습니다."}
          </p>
        </section>
      </div>
      <section className="overflow-hidden rounded-2xl border bg-background">
        <h2 className="p-5 font-semibold">
          노바 입금 내역 · {sales} 매출 기준
        </h2>
        {!nova ? (
          <p className="border-t p-5 text-sm text-muted-foreground">
            해당 월의 노바 정산서와 결제·환불 내역이 없습니다.
          </p>
        ) : (
          <div className="overflow-x-auto">
            {nova.estimated && (
              <p className="px-5 pb-4 text-sm text-muted-foreground">
                결제일 기준 매출에서 해당 월 환불액을 차감했습니다. PG 7.5%와 PG
                차감 후 노바 수수료 3.3%를 적용한 예상액이며, 추가 서비스비는
                정산서 등록 후 반영됩니다.
              </p>
            )}
            <table className={table}>
              <thead>
                <tr>
                  <th className="text-left">
                    {nova.estimated ? "강사 / 강의" : "강사"}
                  </th>
                  <th>토스 매출</th>
                  <th>PG 수수료</th>
                  <th>노바 수수료</th>
                  <th>추가 서비스비</th>
                  <th>비즈업클래스 정산금</th>
                </tr>
              </thead>
              <tbody>
                {nova.rows.map((row, index) => (
                  <tr key={index}>
                    <td className="text-left">
                      {row.instructor}
                      {row.courseName && (
                        <div className="max-w-md whitespace-normal text-xs text-muted-foreground">
                          {row.courseName}
                        </div>
                      )}
                    </td>
                    <td>{won(row.tossSales)}</td>
                    <td>{won(row.pgFee)}</td>
                    <td>{won(row.systemNovaFee)}</td>
                    <td>{won(row.additionalServiceFee)}</td>
                    <td className="font-semibold">
                      {won(row.settlementAmount)}
                    </td>
                  </tr>
                ))}
                {Math.abs(nova.adjustment) >= 0.01 && (
                  <tr className="text-amber-700">
                    <td colSpan={5} className="text-left">
                      정산서 기재액과 계산 합계의 차이
                    </td>
                    <td>{won(nova.adjustment)}</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td className="text-left">합계</td>
                  <td>
                    {won(
                      nova.rows.reduce((sum, row) => sum + row.tossSales, 0),
                    )}
                  </td>
                  <td colSpan={3}>입금 예정액</td>
                  <td>{won(nova.amount)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
      <section className="overflow-hidden rounded-2xl border bg-background">
        <div className="flex flex-wrap items-center justify-between gap-2 p-5">
          <h2 className="font-semibold">
            강사 지급 내역 · {completionMonth} 유료강의 종료 기준
          </h2>
          <span className="text-sm">
            미지급 {payouts.filter((row) => !row.paid).length.toLocaleString()}
            건 · {totals.missing ? "산정분 " : ""}
            {won(totals.unpaid)}
          </span>
        </div>
        {!payouts.length ? (
          <p className="border-t p-5 text-sm text-muted-foreground">
            해당 월에 지급 대상 강의가 없습니다.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead>
                <tr>
                  <th className="text-left">유료강의 종료일</th>
                  <th className="text-left">강의명</th>
                  <th className="text-left">강사</th>
                  <th>금액 기준</th>
                  <th>지급 상태</th>
                  <th>강사 지급액</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map(
                  ({ course, amount, confirmed, paid, recipients }) => (
                    <tr key={course.id}>
                      <td className="text-left">
                        {course.period.end}
                        {course.period.estimated && (
                          <span className="ml-2 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">
                            추산 · 시작일 + 6주
                          </span>
                        )}
                      </td>
                      <td className="max-w-md whitespace-normal text-left">
                        <Link
                          prefetch={false}
                          className="font-medium hover:underline"
                          href={
                            base +
                            "/" +
                            course.id +
                            "?tab=" +
                            (confirmed ? "settlement" : "preliminary")
                          }
                        >
                          {course.name}{" "}
                          {course.cohort && `(${course.cohort}기)`}
                        </Link>
                      </td>
                      <td className="text-left">
                        {course.instructor_name}
                        {recipients.length > 1 &&
                          recipients.map((person, i) => (
                            <div
                              key={i}
                              className="text-xs text-muted-foreground"
                            >
                              {person.name} {won(person.amount)}
                            </div>
                          ))}
                      </td>
                      <td>
                        {amount == null
                          ? "미산정"
                          : confirmed
                            ? "최종 확정"
                            : "예비정산"}
                      </td>
                      <td>
                        <span
                          className={
                            paid ? "text-emerald-700" : "text-amber-700"
                          }
                        >
                          {paid ? "지급 완료" : "미지급"}
                        </span>
                      </td>
                      <td className="font-semibold">{won(amount)}</td>
                    </tr>
                  ),
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} className="text-left">
                    {totals.missing ? "산정분 합계" : "합계"}
                  </td>
                  <td>{won(totals.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
