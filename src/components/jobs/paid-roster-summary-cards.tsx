import { Card, CardContent } from "@/components/ui/card";
import { CourseSummaryCard } from "@/components/course-operations/course-summary-card";
import type { PaidRosterSummary } from "@/lib/jobs/paid-roster-summary";

const money = (value: number) =>
  `${value.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}원`;

export function PaidRosterSummaryCards({ summary, detailed = false, courseId }: { summary: PaidRosterSummary; detailed?: boolean; courseId?: string }) {
  return (
    <section aria-label="유료수강생 결제 요약" className={detailed ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-4" : "grid gap-3 @sm:grid-cols-2"}>
      <CourseSummaryCard title="전체 결제자 수" courseId={courseId} target="orders">
        <CardContent>
          <p className="text-sm text-muted-foreground">전체 결제자 수</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {summary.payerCount.toLocaleString("ko-KR")}
            <span className="ml-1 text-sm font-normal text-muted-foreground">명</span>
            {summary.options.length > 0 ? (
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                ({summary.options.map((option) => `${option.optionName} ${option.payerCount.toLocaleString("ko-KR")}명`).join(" / ")})
              </span>
            ) : null}
          </p>
        </CardContent>
      </CourseSummaryCard>
      <CourseSummaryCard title="전체 결제금액" courseId={courseId} target="orders">
        <CardContent>
          <p className="text-sm text-muted-foreground">전체 결제금액</p>
          <p className="mt-2 break-all text-2xl font-semibold tabular-nums">
            {money(summary.paymentAmount)}
          </p>
        </CardContent>
      </CourseSummaryCard>
      {detailed && <>
        <Card role="group" aria-label="환불자" className="border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/20">
          <CardContent>
            <p className="text-sm text-muted-foreground">환불자 수</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{summary.refundedPayerCount.toLocaleString("ko-KR")}<span className="ml-1 text-sm font-normal text-muted-foreground">명</span></p>
            <p className="mt-3 text-sm tabular-nums">환불금액 {money(summary.refundAmount)}</p>
            {summary.missingRefundAmountCount > 0 && <p className="text-xs text-muted-foreground">금액 미입력 {summary.missingRefundAmountCount.toLocaleString("ko-KR")}건</p>}
          </CardContent>
        </Card>
        <Card role="group" aria-label="현금입금자" className="border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20">
          <CardContent>
            <p className="text-sm text-muted-foreground">현금입금자 수</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{summary.cashPayerCount.toLocaleString("ko-KR")}<span className="ml-1 text-sm font-normal text-muted-foreground">명</span></p>
            <p className="mt-3 text-sm tabular-nums">입금액 {money(summary.cashPaymentAmount)}</p>
            <span className="mt-2 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">현금영수증 미발행 {summary.cashReceiptMissingCount.toLocaleString("ko-KR")}명</span>
          </CardContent>
        </Card>
      </>}
    </section>
  );
}
