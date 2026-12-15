"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { calculateCostSettlement } from "@/lib/course-settlements/engine";

type Estimate = ReturnType<typeof calculateCostSettlement>;
const won = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;

function AmountRow({ label, amount }: { label: string; amount: number }) {
  return <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-0">
    <dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium tabular-nums">{won(amount)}</dd>
  </div>;
}

export function PreliminarySettlement({ courseId }: { courseId: string }) {
  const [result, setResult] = useState<Estimate | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/course-operations/${courseId}/preliminary-settlement`, {
          cache: "no-store", signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "예비정산을 불러오지 못했습니다.");
        if (!controller.signal.aborted) setResult(body);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "예비정산을 불러오지 못했습니다.");
      }
    }
    void load();
    return () => controller.abort();
  }, [courseId, revision]);

  if (error) return <div className="space-y-3 py-6"><p role="alert">{error}</p>
    <Button variant="outline" onClick={() => { setError(""); setRevision(value => value + 1); }}>다시 시도</Button>
  </div>;
  if (!result) return <p role="status" className="py-10 text-center text-muted-foreground">예비정산을 계산하고 있습니다.</p>;

  return <section aria-label="예비정산" className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <Card className="border-primary/30 bg-primary/5"><CardContent>
        <h2 className="text-sm font-medium">강사 예상 지급액</h2>
        <p className="my-2 text-2xl font-semibold tabular-nums">{won(result.instructorFinal)}</p>
        <p className="text-sm text-muted-foreground">배분율 {result.instructorRatioPercent}% · 부가세 {won(result.vat)} 포함</p>
      </CardContent></Card>
      <Card><CardContent>
        <h2 className="text-sm font-medium">회사 예상 지급액</h2>
        <p className="my-2 text-2xl font-semibold tabular-nums">{won(result.companyFinal)}</p>
        <p className="text-sm text-muted-foreground">배분율 {result.companyRatioPercent}% · 회사 부담 비용 차감 후</p>
      </CardContent></Card>
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>매출 및 수수료</CardTitle></CardHeader><CardContent><dl className="text-sm">
        <AmountRow label="주문내역 매출" amount={result.originalSales} />
        <AmountRow label="수동 추가 현금결제" amount={result.manualCashSales} />
        <AmountRow label="전체 매출" amount={result.totalSales} />
        <AmountRow label="예상 PG 수수료 (주문 매출의 7.5%)" amount={result.pgFee} />
        <AmountRow label="예상 노바 수수료 (PG 차감 후 주문 매출의 3.3%)" amount={result.novaFee} />
        <AmountRow label="광고비·RS 비용 합계" amount={result.settlementTargetCost} />
        {result.settlementTargetCostItems.length > 0 && <div className="ml-4 border-l pl-3">
          {result.settlementTargetCostItems.map(item => <AmountRow key={item.label} label={item.label} amount={item.amount} />)}
        </div>}
        <AmountRow label="정산 대상 매출" amount={result.settlementTargetRevenue} />
      </dl></CardContent></Card>
      <Card><CardHeader><CardTitle>지급완료 비용</CardTitle></CardHeader><CardContent><dl className="text-sm">
        <AmountRow label="강사 단독 부담" amount={result.costs.instructor} />
        <AmountRow label="회사 단독 부담" amount={result.costs.company} />
        <AmountRow label="공동 부담 중 강사분" amount={result.costs.sharedInstructor} />
        <AmountRow label="공동 부담 중 회사분" amount={result.costs.sharedCompany} />
        <AmountRow label="반영 비용 합계" amount={result.costs.instructor + result.costs.company + result.costs.shared} />
      </dl></CardContent></Card>
    </div>
  </section>;
}
