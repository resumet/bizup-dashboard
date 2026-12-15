"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, Building2, CheckCircle2, Download, Landmark, Loader2, Plus, Printer, ReceiptText, Save, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { CourseCost, CourseCostBurden, YoutubeAppearanceFeeCostDetails, YoutubeRsCostDetails } from "@/lib/course-costs/types";
import { companyCostCalculationRows, sharedCostCalculationRows } from "@/lib/course-settlements/calculation-rows";
import { calculateCostSettlement, roundWon, type InstructorSettlement, type MonthlyAnalysis, type SettlementCost } from "@/lib/course-settlements/engine";
import { escapePrintHtml } from "@/lib/course-settlements/print";
import { printStatementWithStudents } from "@/lib/course-settlements/print-students";
import { sharedCostEvidenceAppendixHtml } from "@/lib/course-settlements/shared-cost-evidence-appendix";
import { createSettlementStatementDraft, distributeInstructorPayout, type SettlementStatementDraft } from "@/lib/course-settlements/statement";
import { youtubeChannelCostAppendixHtml } from "@/lib/course-settlements/youtube-rs-appendix";
import type { ManualCashSummary } from "@/lib/course-settlements/manual-cash";
import { ToastNotice } from "@/components/ui/toast";

const ISSUER = "주식회사 비즈업클래스";

const currency = (value: number) => `${roundWon(value).toLocaleString("ko-KR")}원`;

type CalculationRow = { code: string; label: string; value: number; formula: string; emphasized?: boolean; detail?: boolean };

function SummaryMetric({ label, value, unit = "원", tone = "default" }: {
  label: string;
  value: number;
  unit?: "원" | "건" | "명";
  tone?: "default" | "primary" | "instructor";
}) {
  const toneClass = tone === "primary"
    ? "border-blue-200 bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-lg shadow-blue-950/10"
    : tone === "instructor"
      ? "border-emerald-200 bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-950/10"
      : "border-border/70 bg-card";
  const labelClass = tone === "default" ? "text-muted-foreground" : "text-white/75";
  return (
    <div className={`min-w-0 rounded-2xl border p-5 ${toneClass}`}>
      <p className={`text-xs font-semibold tracking-[0.12em] ${labelClass}`}>{label}</p>
      <p className="mt-3 break-all text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
        {roundWon(value).toLocaleString("ko-KR")}<span className="ml-1 text-sm font-medium opacity-75">{unit}</span>
      </p>
    </div>
  );
}

function CompanyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid min-w-0 grid-cols-[5.5rem_1fr] gap-3 border-t border-border/60 py-2.5 first:border-t-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-medium">{value || "-"}</dd>
    </div>
  );
}

function CostTable({ title, description, burden, costs }: {
  title: string;
  description: string;
  burden: CourseCostBurden;
  costs: CourseCost[];
}) {
  const rows = costs.filter((cost) => cost.burdenType === burden);
  const total = rows.reduce((sum, cost) => sum + cost.grossAmount, 0);
  return (
    <section className="overflow-hidden rounded-xl border border-border/70">
      <div className="flex flex-wrap items-end justify-between gap-3 bg-muted/40 px-4 py-3.5">
        <div><h3 className="font-semibold">{title}</h3><p className="mt-0.5 text-xs text-muted-foreground">{description}</p></div>
        <Badge variant="secondary">{rows.length.toLocaleString("ko-KR")}건</Badge>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead className="w-[50%] px-4">비용명</TableHead><TableHead className="w-[25%]">담당자</TableHead><TableHead className="w-[25%] pr-4 text-right">금액</TableHead></TableRow></TableHeader>
        <TableBody>
          {rows.length ? rows.map((cost) => (
            <TableRow key={cost.id}>
              <TableCell className="px-4 font-medium">{cost.name}</TableCell>
              <TableCell className="text-muted-foreground">{cost.managerName || "-"}</TableCell>
              <TableCell className="pr-4 text-right font-medium tabular-nums">{currency(cost.grossAmount)}</TableCell>
            </TableRow>
          )) : <TableRow><TableCell colSpan={3} className="h-20 text-center text-muted-foreground">정산에 반영된 비용이 없습니다.</TableCell></TableRow>}
        </TableBody>
        <TableFooter><TableRow><TableCell colSpan={2} className="px-4 font-semibold">{title} 총합</TableCell><TableCell className="pr-4 text-right text-base font-bold tabular-nums">{currency(total)}</TableCell></TableRow></TableFooter>
      </Table>
    </section>
  );
}

function YoutubePayoutDetails({ costs }: { costs: CourseCost[] }) {
  const appearanceCosts = costs.filter((cost): cost is CourseCost & { calculationDetails: YoutubeAppearanceFeeCostDetails } => cost.calculationDetails?.kind === "YOUTUBE_APPEARANCE_FEE");
  const rsCosts = costs.filter((cost): cost is CourseCost & { calculationDetails: YoutubeRsCostDetails } => cost.calculationDetails?.kind === "YOUTUBE_RS");
  const legacyYoutubeCosts = costs.filter((cost) => !cost.calculationDetails && (cost.categoryCode === "YOUTUBE_RS" || cost.categoryCode === "YOUTUBE_FIXED"));
  const appearanceChannels = appearanceCosts.flatMap((cost) => cost.calculationDetails.channels.filter((channel) => channel.included && channel.appearanceFee !== null));
  const appearanceTotal = appearanceChannels.reduce((sum, channel) => sum + (channel.appearanceFee ?? 0) * 1.1, 0);
  if (!appearanceCosts.length && !rsCosts.length && !legacyYoutubeCosts.length) return null;
  return <Card>
    <CardHeader><CardTitle>유튜브 출연 지급 상세</CardTitle></CardHeader>
    <CardContent className="space-y-5 [&>div.rounded-lg.border.px-3.py-2]:hidden">
      {false && appearanceCosts.map((cost) => {
        const channels = cost.calculationDetails.channels.filter((channel) => channel.included && channel.appearanceFee !== null);
        const total = channels.reduce((sum, channel) => sum + (channel.appearanceFee ?? 0) * 1.1, 0);
        return <section key={cost.id} className="overflow-hidden rounded-xl border">
          <div className="flex items-center justify-between gap-3 bg-muted/40 px-4 py-3"><h3 className="font-semibold">출연료 · {cost.name}</h3><strong className="tabular-nums">{currency(total)}</strong></div>
          <Table><TableHeader><TableRow><TableHead>출연 채널</TableHead><TableHead className="text-right">공급가액</TableHead><TableHead className="text-right">부가세</TableHead><TableHead className="text-right">최종 지급액</TableHead></TableRow></TableHeader><TableBody>
            {channels.map((channel) => { const supply = channel.appearanceFee ?? 0; const vat = Math.round(supply * 0.1); return <TableRow key={channel.appearanceId}><TableCell className="font-medium">{channel.channelName}</TableCell><TableCell className="text-right tabular-nums">{currency(supply)}</TableCell><TableCell className="text-right tabular-nums">{currency(vat)}</TableCell><TableCell className="text-right font-semibold tabular-nums">{currency(supply + vat)}</TableCell></TableRow>; })}
          </TableBody></Table>
        </section>;
      })}
      {appearanceChannels.length ? <section className="overflow-hidden rounded-xl border"><div className="flex items-center justify-between gap-3 bg-muted/40 px-4 py-3"><h3 className="font-semibold">유튜브 출연료 지급 상세</h3><strong className="tabular-nums">합계 {currency(appearanceTotal)}</strong></div><Table><TableHeader><TableRow><TableHead className="w-16 text-center">번호</TableHead><TableHead>채널이름</TableHead><TableHead className="text-right">공급가액</TableHead><TableHead className="text-right">부가세</TableHead><TableHead className="text-right">최종지급액</TableHead></TableRow></TableHeader><TableBody>{appearanceChannels.map((channel, index) => { const supply = channel.appearanceFee ?? 0; const vat = Math.round(supply * 0.1); return <TableRow key={channel.appearanceId}><TableCell className="text-center">{index + 1}.</TableCell><TableCell className="font-medium">{channel.channelName}</TableCell><TableCell className="text-right tabular-nums">{currency(supply)}</TableCell><TableCell className="text-right tabular-nums">{currency(vat)}</TableCell><TableCell className="text-right font-semibold tabular-nums">{currency(supply + vat)}</TableCell></TableRow>; })}</TableBody><TableFooter><TableRow><TableCell colSpan={4} className="text-right font-semibold">합계 최종지급액</TableCell><TableCell className="text-right text-base font-bold tabular-nums">{currency(appearanceTotal)}</TableCell></TableRow></TableFooter></Table></section> : null}
      {rsCosts.map((cost) => <section key={cost.id} className="overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between gap-3 bg-muted/40 px-4 py-3"><h3 className="font-semibold">RS 수수료 · {cost.name}</h3><strong className="tabular-nums">{currency(cost.grossAmount)}</strong></div>
        {cost.calculationDetails.channels.filter((channel) => channel.payers.some((payer) => payer.included)).map((channel) => {
          const payers = channel.payers.filter((payer) => payer.included); const total = payers.reduce((sum, payer) => sum + payer.feeAmount, 0);
          return <div key={channel.appearanceId} className="border-t first:border-t-0"><div className="flex items-center justify-between bg-muted/20 px-4 py-2 text-sm"><span className="font-medium">{channel.channelName}</span><span className="font-semibold tabular-nums">채널 합계 {currency(total)}</span></div><Table><TableHeader><TableRow><TableHead>결제자</TableHead><TableHead>결제 상태</TableHead><TableHead className="text-right">결제금액</TableHead><TableHead className="text-right">RS 비율</TableHead><TableHead className="text-right">RS 수수료</TableHead></TableRow></TableHeader><TableBody>{payers.map((payer) => <TableRow key={payer.orderId}><TableCell className="font-medium">{payer.name}</TableCell><TableCell>{payer.paymentStatus === "partial" ? <Badge className="border-amber-200 bg-amber-100 text-amber-800 hover:bg-amber-100">부분환불</Badge> : <Badge variant="secondary">결제자</Badge>}</TableCell><TableCell className="text-right tabular-nums">{currency(payer.paymentAmount)}</TableCell><TableCell className="text-right tabular-nums">{channel.rsPercent === null ? "미설정" : `${channel.rsPercent}%`}</TableCell><TableCell className="text-right font-semibold tabular-nums">{currency(payer.feeAmount)}</TableCell></TableRow>)}</TableBody></Table></div>;
        })}
      </section>)}
      {rsCosts.map((cost) => cost.calculationDetails.channels.flatMap((channel) => channel.payers.filter((payer) => payer.included).map((payer) => <div key={`${cost.id}-${channel.appearanceId}-${payer.orderId}`} className="rounded-lg border px-3 py-2"><div className="mb-2 flex items-center justify-between text-sm font-semibold"><span>{payer.name}</span><span>{channel.channelName}</span></div><div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-5"><span>결제금액 <b className="text-foreground">{currency(payer.paymentAmount)}</b></span><span>PG 수수료(7.5%) <b className="text-foreground">{currency(Math.round(payer.paymentAmount * 0.075))}</b></span><span>RS 수수료율 <b className="text-foreground">{channel.rsPercent === null ? "미설정" : `${channel.rsPercent}%`}</b></span><span>RS 수수료 <b className="text-foreground">{currency(payer.feeAmount)}</b></span><span>{payer.paymentStatus === "partial" ? "부분환불" : "결제"}</span></div></div>)))}
      {legacyYoutubeCosts.length ? <section className="rounded-lg border border-amber-200 bg-amber-50/60 p-4"><h3 className="mb-3 font-semibold">기존 유튜브 비용</h3><p className="mb-3 text-xs text-muted-foreground">기존에 저장된 비용은 결제자·채널별 상세 데이터가 없어 비용 항목과 금액만 표시됩니다.</p><div className="space-y-2">{legacyYoutubeCosts.map((cost) => <div key={cost.id} className="flex items-center justify-between rounded border bg-background px-3 py-2 text-sm"><span>{cost.name}</span><strong>{currency(cost.grossAmount)}</strong></div>)}</div></section> : null}
    </CardContent>
  </Card>;
}

function toSettlementCost(cost: CourseCost): SettlementCost {
  return {
    id: cost.id,
    name: cost.name,
    burden: cost.burdenType === "INSTRUCTOR" ? "instructor" : cost.burdenType === "SHARED" ? "shared" : "company",
    manager: cost.managerName,
    amount: cost.grossAmount,
    occurredOn: cost.paidDate,
    note: cost.note,
    evidenceRequired: cost.evidenceRequired,
    evidenceType: "기타",
    evidenceNeedsReview: cost.evidenceNeedsReview,
    attachments: cost.attachments.map((file) => ({ id: file.id, name: file.originalName, type: file.mimeType, size: file.size, url: file.url })),
    companyShareAmount: cost.companyShareAmount,
    instructorShareAmount: cost.instructorShareAmount,
  };
}

function printCostSection(title: string, burden: CourseCostBurden, costs: CourseCost[]) {
  const rows = costs.filter((cost) => cost.burdenType === burden);
  const total = rows.reduce((sum, cost) => sum + cost.grossAmount, 0);
  const body = rows.length
    ? rows.map((cost) => `<tr><td>${escapePrintHtml(cost.name)}</td><td>${escapePrintHtml(cost.managerName || "-")}</td><td class="number">${currency(cost.grossAmount)}</td></tr>`).join("")
    : '<tr><td colspan="3" class="empty">정산에 반영된 비용이 없습니다.</td></tr>';
  return `<section class="cost-section"><div class="section-heading"><h3>${title}</h3><span>${rows.length.toLocaleString("ko-KR")}건</span></div><table><thead><tr><th>비용명</th><th>담당자</th><th class="number">금액</th></tr></thead><tbody>${body}</tbody><tfoot><tr class="total"><td colspan="2">${title} 총합</td><td class="number">${currency(total)}</td></tr></tfoot></table></section>`;
}

export function SettlementStatement({ instructor, manualCash, monthlyAnalyses, courseId, courseName, courseCosts, appliedCourseCosts, costsAreSnapshot, draft: savedDraft, onChange, onSave, onConfirm, onReopen, busy }: {
  instructor: InstructorSettlement;
  manualCash: ManualCashSummary;
  monthlyAnalyses: MonthlyAnalysis[];
  courseId: string;
  courseName: string;
  courseCosts: CourseCost[];
  appliedCourseCosts: CourseCost[];
  costsAreSnapshot: boolean;
  draft?: SettlementStatementDraft;
  onChange: (draft: SettlementStatementDraft) => void;
  onSave: (draft: SettlementStatementDraft) => Promise<SettlementStatementDraft>;
  onConfirm: (draft: SettlementStatementDraft) => Promise<SettlementStatementDraft>;
  onReopen: () => Promise<void>;
  busy: boolean;
}) {
  const draft = savedDraft ?? createSettlementStatementDraft(courseName);
  const confirmed = Boolean(draft.confirmedAt);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [printing, setPrinting] = useState(false);
  const settlementCosts = useMemo(() => appliedCourseCosts.map(toSettlementCost), [appliedCourseCosts]);
  const displayCosts = useMemo(() => {
    const currentById = new Map(courseCosts.map((cost) => [cost.id, cost]));
    const mapped = appliedCourseCosts.map((cost) => {
      const current = currentById.get(cost.id);
      return current?.calculationDetails ? { ...cost, calculationDetails: current.calculationDetails } : cost;
    });
    const ids = new Set(mapped.map((cost) => cost.id));
    return [...mapped, ...courseCosts.filter((cost) => !ids.has(cost.id) && (cost.categoryCode === "YOUTUBE_RS" || cost.categoryCode === "YOUTUBE_FIXED"))];
  }, [appliedCourseCosts, courseCosts]);
  const calculation = useMemo(() => calculateCostSettlement({
    totalSales: instructor.totalSales,
    pgFee: instructor.pgFee,
    novaFee: instructor.systemNovaFee,
    additionalServiceFee: instructor.additionalServiceFee,
    manualCashSales: manualCash.amount,
    costs: settlementCosts,
    instructorRatioPercent: draft.instructorRatioPercent,
  }), [draft.instructorRatioPercent, instructor.additionalServiceFee, manualCash.amount, instructor.pgFee, instructor.systemNovaFee, instructor.totalSales, settlementCosts]);
  const transactionMetrics = useMemo(() => {
    const payers = new Set<string>();
    let paymentCount = 0;
    let refundCount = 0;
    let cashPaymentCount = manualCash.paymentCount;
    for (const month of monthlyAnalyses) {
      const source = month.detailsByInstructor[instructor.instructor];
      if (!source) continue;
      for (const row of source.toss) {
        if (row.buyer) payers.add(`name:${row.buyer}`);
        paymentCount += 1;
        if (row.amount < 0 || row.status.includes("취소")) refundCount += 1;
      }
      for (const row of source.cash) {
        const payer = row.email || row.phone || row.buyer;
        if (payer) payers.add(`cash:${payer}`);
        paymentCount += 1;
        if (row.paymentAmount > 0) cashPaymentCount += 1;
        if (row.cancellationAmount !== 0) refundCount += 1;
      }
    }
    return { payerCount: payers.size + manualCash.payerCount, paymentCount: paymentCount + manualCash.paymentCount, refundCount, cashPaymentCount };
  }, [instructor.instructor, monthlyAnalyses, manualCash.payerCount, manualCash.paymentCount]);
  const paymentInfo = [
    ["전체 결제자 수", transactionMetrics.payerCount, "명"], ["결제 건수", transactionMetrics.paymentCount, "건"],
    ["환불 건수", transactionMetrics.refundCount, "건"], ["현금결제 건수", transactionMetrics.cashPaymentCount, "건"],
  ] as const;
  const defaultInstructorShared = roundWon(calculation.costs.shared * calculation.instructorRatioPercent / 100);
  const sharedInstructorAdjustment = calculation.costs.sharedInstructor - defaultInstructorShared;
  const sharedCompanyAdjustment = calculation.costs.sharedCompany - (calculation.costs.shared - defaultInstructorShared);
  const calculationRows: CalculationRow[] = [
    { code: "A1", label: "원본 매출", value: calculation.originalSales, formula: "원본 결제 매출 합계" },
    { code: "A2", label: "현금결제 매출", value: calculation.manualCashSales, formula: `수동 추가 현금결제 ${manualCash.payerCount.toLocaleString("ko-KR")}명 합계` },
    { code: "A", label: "전체 매출", value: calculation.totalSales, formula: "A1 + A2" },
    { code: "B", label: "PG 수수료", value: calculation.pgFee, formula: "결제대행사 수수료 합계" },
    { code: "C", label: "노바 수수료", value: calculation.novaFee, formula: "시스템 노바 수수료 합계" },
    { code: "C1", label: "부가서비스", value: calculation.additionalServiceFee, formula: "부가서비스 이용료 합계" },
    { code: "D", label: "정산대상 매출", value: calculation.settlementTargetRevenue, formula: "A − B − C − C1" },
    { code: "E", label: "공동 부담액", value: calculation.costs.shared, formula: "공동 부담 비용 총합" },
    ...sharedCostCalculationRows(appliedCourseCosts),
    { code: "F", label: "분배 기준액", value: calculation.distributionBase, formula: "D − E" },
    { code: "G", label: "강사 기본분", value: calculation.instructorBase, formula: `F × ${calculation.instructorRatioPercent}%`, emphasized: true },
    { code: "H", label: "강사 부담액", value: calculation.costs.instructor, formula: "강사 단독 부담 비용 총합" },
    { code: "I", label: "공동비용 강사 조정액", value: sharedInstructorAdjustment, formula: `공동비용 강사 부담액 − (E × ${calculation.instructorRatioPercent}%)` },
    { code: "J", label: "강사 공급가액", value: calculation.instructorSupply, formula: "G − H − I" },
    { code: "K", label: "부가세", value: calculation.vat, formula: "J × 10%" },
    { code: "L", label: "최종 강사 지급액", value: calculation.instructorFinal, formula: "J + K", emphasized: true },
    { code: "M", label: "회사 기본분", value: calculation.companyBase, formula: `F × ${calculation.companyRatioPercent}%` },
    { code: "N", label: "회사 부담액", value: calculation.costs.company, formula: "회사 단독 부담 비용 총합" },
    ...companyCostCalculationRows(appliedCourseCosts),
    { code: "O", label: "공동비용 회사 조정액", value: sharedCompanyAdjustment, formula: `공동비용 회사 부담액 − (E × ${calculation.companyRatioPercent}%)` },
    { code: "P", label: "최종 회사분", value: calculation.companyFinal, formula: "M − N − O", emphasized: true },
  ];
  const missingEvidence = appliedCourseCosts.filter((cost) => cost.evidenceRequired && cost.attachments.length === 0);
  const instructorPayouts = useMemo(
    () => distributeInstructorPayout(calculation.instructorFinal, draft.instructorAllocations),
    [calculation.instructorFinal, draft.instructorAllocations],
  );
  const allocationIsValid = draft.instructorAllocations.length > 0 && Math.abs(instructorPayouts.totalRatioPercent - 100) < 0.0001;
  const targetCompanyName = "전체 정산내역";
  const patchDraft = (patch: Partial<SettlementStatementDraft>) => onChange({ ...draft, ...patch });

  async function run(action: () => Promise<SettlementStatementDraft>, success: string) {
    setError(""); setNotice("");
    if (!draft.lectureName.trim()) { setError("강의명을 입력해 주세요."); return; }
    try { onChange(await action()); setNotice(success); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "요청을 처리하지 못했습니다."); }
  }

  function downloadDraft() {
    const payload = { kind: "bizup-course-settlement", version: 3, savedAt: new Date().toISOString(), issuer: ISSUER, instructor, manualCash, draft, costs: appliedCourseCosts, ledgerCosts: courseCosts, calculation };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${instructor.instructor}_정산정보.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function printStatement() {
    if (!draft.lectureName.trim()) {
      setError("PDF 출력 전에 강의명을 입력해 주세요.");
      return;
    }
    const companyInformation = `<div class="company-grid"><section class="company-card"><div class="company-title"><span>TO</span><strong>정산 대상 회사</strong></div><dl><dt>회사/사업자명</dt><dd>${escapePrintHtml(targetCompanyName)}</dd><dt>대표자</dt><dd>${escapePrintHtml(draft.recipientRepresentative || instructor.instructor)}</dd><dt>사업자등록번호</dt><dd>${escapePrintHtml(draft.recipientBusinessNumber || "-")}</dd><dt>연락처</dt><dd>${escapePrintHtml(draft.recipientContact || "-")}</dd></dl></section><section class="company-card issuer"><div class="company-title"><span>FROM</span><strong>비즈업클래스 회사 정보</strong></div><dl><dt>회사명</dt><dd>${ISSUER}</dd><dt>대표자</dt><dd>${escapePrintHtml(draft.issuerRepresentative || "-")}</dd><dt>사업자등록번호</dt><dd>${escapePrintHtml(draft.issuerBusinessNumber || "-")}</dd><dt>연락처</dt><dd>${escapePrintHtml(draft.issuerContact || "-")}</dd></dl></section></div>`;
    const primarySummary = `<div class="summary-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))"><div class="summary-card primary"><span>전체 매출</span><strong>${currency(calculation.totalSales)}</strong></div><div class="summary-card"><span>공동 부담액</span><strong>${currency(calculation.costs.shared)}</strong></div><div class="summary-card success"><span>최종 강사 지급액</span><strong>${currency(calculation.instructorFinal)}</strong></div><div class="summary-card"><b>결제정보</b>${paymentInfo.map(([label,value,unit]) => `<div style="display:flex;justify-content:space-between;gap:4px"><span>${label}</span><b>${value.toLocaleString("ko-KR")}${unit}</b></div>`).join("")}</div></div>`;
    const costs = [printCostSection("공동 부담액", "SHARED", appliedCourseCosts), printCostSection("회사 부담액", "COMPANY", appliedCourseCosts), printCostSection("강사 부담액", "INSTRUCTOR", appliedCourseCosts)].join("");
    const instructorAllocationCards = instructorPayouts.payouts.map((item) => `<article class="instructor-allocation-card"><strong>${escapePrintHtml(item.name)}</strong><dl><div><dt>배분율</dt><dd>${item.ratioPercent}%</dd></div><div><dt>정산금액</dt><dd>${currency(item.amount)}</dd></div></dl></article>`).join("") || '<p class="allocation-empty">강사별 배분 내역이 없습니다.</p>';
    const instructorAllocationSection = `<section class="instructor-allocation-section"><div class="instructor-allocation-heading"><h2>강사별 정산 배분</h2><span>합계 ${instructorPayouts.totalRatioPercent}% · ${currency(instructorPayouts.distributedAmount)}</span></div><div class="instructor-allocation-grid">${instructorAllocationCards}</div></section>`;
    const flow = calculationRows.map((row) => {
      const rowClass = [row.emphasized ? "highlight" : "", row.detail ? "detail" : ""].filter(Boolean).join(" ");
      return `<tr${rowClass ? ` class="${rowClass}"` : ""}><td class="code">${escapePrintHtml(row.code)}</td><th>${escapePrintHtml(row.label)}</th><td class="number">${currency(row.value)}</td><td class="formula">${escapePrintHtml(row.formula)}</td></tr>`;
    }).join("");
    const body = `<style>.calculation-table .detail td{background:#f8fafc;color:#475467}.calculation-table .detail th{background:#f8fafc;color:#475467;font-weight:600;padding-left:20px}.instructor-allocation-section{margin-top:20px;break-inside:avoid}.instructor-allocation-heading{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #172033}.instructor-allocation-heading h2{margin:0;padding-bottom:6px;border:0}.instructor-allocation-heading span{color:#667085;font-size:9px;font-weight:700}.instructor-allocation-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:9px}.instructor-allocation-card{border:1px solid #bfdbfe;border-radius:9px;background:#f8fbff;padding:10px;break-inside:avoid}.instructor-allocation-card>strong{display:block;color:#172033;font-size:12px}.instructor-allocation-card dl{display:grid;grid-template-columns:1fr;gap:5px;margin:9px 0 0}.instructor-allocation-card dl div{display:flex;align-items:baseline;justify-content:space-between;gap:7px}.instructor-allocation-card dt{color:#667085;font-size:8.5px}.instructor-allocation-card dd{margin:0;color:#172033;font-size:10px;font-weight:800;text-align:right;white-space:nowrap}.allocation-empty{grid-column:1/-1;margin:0;border:1px dashed #d0d5dd;border-radius:9px;color:#667085;padding:10px;text-align:center}</style><header class="document-header"><div><h1>${escapePrintHtml(draft.lectureName)} 최종 정산서</h1><p class="meta">강의기간 ${escapePrintHtml(draft.coursePeriod)} · 정산기간 ${escapePrintHtml(draft.settlementPeriod)} · 발행일 ${escapePrintHtml(draft.issueDate)} · 담당자 ${escapePrintHtml(draft.manager)}</p></div><div class="document-status">${escapePrintHtml(draft.status)}</div></header>${companyInformation}${instructorAllocationSection}<h2>정산 요약</h2>${primarySummary}<h2>비용 상세</h2>${costs}<h2>최종 정산 계산</h2><table class="calculation-table"><thead><tr><th class="code">코드</th><th>항목</th><th class="number">금액</th><th>계산식</th></tr></thead><tbody>${flow}</tbody></table>`;
    setError("");
    setPrinting(true);
    const latestCostsResponse = await fetch(`/api/course-operations/${encodeURIComponent(courseId)}/costs`, { cache: "no-store" }).catch(() => null);
    const latestCostsPayload = latestCostsResponse?.ok
      ? await latestCostsResponse.json().catch(() => null) as { costs?: CourseCost[] } | null
      : null;
    const latestCosts = Array.isArray(latestCostsPayload?.costs) ? latestCostsPayload.costs : [];
    const costsById = new Map<string, CourseCost>();
    // 최신 원본이 스냅샷보다 우선되어 상세 JSON이 빠진 과거 스냅샷을 보완한다.
    [...appliedCourseCosts, ...courseCosts, ...latestCosts].forEach((cost) => costsById.set(cost.id, cost));
    const printableCosts = [...costsById.values()];
    const youtubeCostAppendix = youtubeChannelCostAppendixHtml(printableCosts);
    const sharedEvidenceAppendix = sharedCostEvidenceAppendixHtml(printableCosts);
    try { await printStatementWithStudents(`${draft.lectureName.replace(/[\\/:*?"<>|]/gu, "_")}_최종_정산서`, body, courseId, youtubeCostAppendix + sharedEvidenceAppendix); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "정산서 인쇄 창을 열지 못했습니다. 다시 시도해 주세요."); }
    finally { setPrinting(false); }
  }

  const inputFields: Array<{ label: string; key: keyof SettlementStatementDraft; placeholder: string; required?: boolean }> = [
    { label: "정산 대상 회사/사업자명", key: "recipientCompanyName", placeholder: instructor.instructor },
    { label: "대표자", key: "recipientRepresentative", placeholder: instructor.instructor },
    { label: "사업자등록번호", key: "recipientBusinessNumber", placeholder: "000-00-00000" },
    { label: "연락처 또는 이메일", key: "recipientContact", placeholder: "010-0000-0000 / email@example.com" },
    { label: "비즈업 대표자", key: "issuerRepresentative", placeholder: "대표자명" },
    { label: "비즈업 사업자등록번호", key: "issuerBusinessNumber", placeholder: "000-00-00000" },
    { label: "비즈업 연락처", key: "issuerContact", placeholder: "전화번호 / 이메일" },
    { label: "강의명", key: "lectureName", placeholder: "", required: true },
    { label: "강의기간", key: "coursePeriod", placeholder: "" },
    { label: "정산기간", key: "settlementPeriod", placeholder: "" },
    { label: "비즈업 정산 담당자", key: "manager", placeholder: "" },
  ];

  return (
    <div className="space-y-5">
      {error ? <Alert variant="destructive"><AlertTitle>처리할 수 없습니다</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      <ToastNotice message={notice} onDismiss={() => setNotice("")} />

      <Card className="border-blue-200/70 bg-gradient-to-br from-blue-50/80 via-background to-indigo-50/60 dark:border-blue-900/50 dark:from-blue-950/30 dark:to-indigo-950/20">
        <CardHeader><div className="flex flex-wrap items-start justify-between gap-4"><div><CardTitle className="text-xl sm:text-2xl">{draft.lectureName} 최종 정산서</CardTitle></div><div className="flex flex-wrap gap-2"><Badge variant={confirmed ? "default" : "outline"}>{draft.status}</Badge>{costsAreSnapshot ? <Badge variant="secondary">확정 스냅샷</Badge> : null}</div></div></CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border bg-background/90 p-4 shadow-sm"><div className="mb-3 flex items-center gap-2"><div className="rounded-lg bg-blue-100 p-2 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><Building2 className="size-4" /></div><div><p className="text-xs font-semibold tracking-wide text-blue-600">TO</p><h3 className="font-semibold">정산 대상 회사</h3></div></div><dl><CompanyField label="회사/사업자명" value={targetCompanyName} /><CompanyField label="대표자" value={draft.recipientRepresentative || instructor.instructor} /><CompanyField label="사업자번호" value={draft.recipientBusinessNumber} /><CompanyField label="연락처" value={draft.recipientContact} /></dl></section>
          <section className="rounded-xl border bg-background/90 p-4 shadow-sm"><div className="mb-3 flex items-center gap-2"><div className="rounded-lg bg-indigo-100 p-2 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"><Landmark className="size-4" /></div><div><p className="text-xs font-semibold tracking-wide text-indigo-600">FROM</p><h3 className="font-semibold">비즈업클래스 회사 정보</h3></div></div><dl><CompanyField label="회사명" value={ISSUER} /><CompanyField label="대표자" value={draft.issuerRepresentative} /><CompanyField label="사업자번호" value={draft.issuerBusinessNumber} /><CompanyField label="연락처" value={draft.issuerContact} /></dl></section>
        </CardContent>
      </Card>

      <section aria-label="핵심 정산 요약" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><SummaryMetric label="전체 매출" value={calculation.totalSales} tone="primary" /><SummaryMetric label="공동 부담액" value={calculation.costs.shared} /><SummaryMetric label="최종 강사 지급액" value={calculation.instructorFinal} tone="instructor" />
        <div className="min-w-0 rounded-2xl border bg-card p-5"><h3 className="text-sm font-semibold">결제정보</h3>
          <dl className="mt-2 space-y-1 text-sm">{paymentInfo.map(([label,value,unit]) => <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{value.toLocaleString("ko-KR")}{unit}</dd>
          </div>)}</dl>
        </div>
      </section>

      <Card><CardHeader><CardTitle>정산서 정보</CardTitle><CardDescription>상단 회사 정보와 문서 발행에 사용할 내용을 입력하세요.</CardDescription></CardHeader><CardContent className="grid gap-x-4 gap-y-5 md:grid-cols-2 lg:grid-cols-4">
        {inputFields.map(({ label, key, placeholder, required }) => <div className="space-y-2" key={key}><Label htmlFor={`statement-${courseId}-${key}`}>{label}{required ? " *" : ""}</Label><Input id={`statement-${courseId}-${key}`} required={required} disabled={confirmed} value={String(draft[key])} placeholder={placeholder} onChange={(event) => patchDraft({ [key]: event.target.value })} /></div>)}
        <div className="space-y-2"><Label>발행일</Label><Input disabled={confirmed} type="date" value={draft.issueDate} onChange={(event) => patchDraft({ issueDate: event.target.value })} /></div>
        <div className="space-y-2"><Label>강사 배분율 (%)</Label><Input disabled={confirmed} type="number" min="0" max="100" step="0.1" value={draft.instructorRatioPercent} onChange={(event) => patchDraft({ instructorRatioPercent: Number(event.target.value) })} /></div>
      </CardContent></Card>

      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">강사별 정산 배분</h3><Button type="button" variant="outline" size="sm" disabled={confirmed} onClick={() => patchDraft({ instructorAllocations: [...draft.instructorAllocations, { name: "", ratioPercent: 0 }] })}><Plus />강사 추가</Button></div>
        {draft.instructorAllocations.map((allocation, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]"><Input aria-label={`강사 ${index + 1} 이름`} disabled={confirmed} placeholder="강사명" value={allocation.name} onChange={(event) => patchDraft({ instructorAllocations: draft.instructorAllocations.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) })} /><Input aria-label={`강사 ${index + 1} 배분율`} disabled={confirmed} type="number" min="0" max="100" step="0.1" placeholder="배분율 (%)" value={allocation.ratioPercent} onChange={(event) => patchDraft({ instructorAllocations: draft.instructorAllocations.map((item, itemIndex) => itemIndex === index ? { ...item, ratioPercent: Number(event.target.value) } : item) })} /><Button type="button" variant="ghost" size="icon" disabled={confirmed} aria-label={`강사 ${index + 1} 삭제`} onClick={() => patchDraft({ instructorAllocations: draft.instructorAllocations.filter((_, itemIndex) => itemIndex !== index) })}><Trash2 /></Button></div>)}
        <div className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${allocationIsValid ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}><span>배분율 합계 {instructorPayouts.totalRatioPercent}%</span><span>강사 지급 합계 {currency(instructorPayouts.distributedAmount)}</span></div>
      </section>

      <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>비용 상세</CardTitle><CardDescription>정산에 반영된 지급 완료 비용을 부담 주체별로 구분했습니다.</CardDescription></div><Button asChild variant="outline"><Link href={`/services/course-operations/students-settlements/${courseId}?tab=costs`}>비용 관리로 이동</Link></Button></div></CardHeader><CardContent className="space-y-4">
        <CostTable title="공동 부담액" description="회사와 강사가 설정 비율로 함께 부담" burden="SHARED" costs={appliedCourseCosts} />
        <CostTable title="회사 부담액" description="회사 단독 부담 비용" burden="COMPANY" costs={appliedCourseCosts} />
        <CostTable title="강사 부담액" description="강사 단독 부담 비용" burden="INSTRUCTOR" costs={appliedCourseCosts} />
      </CardContent></Card>

      <YoutubePayoutDetails costs={displayCosts} />

      <Card><CardHeader><div className="flex items-center gap-3"><div className="rounded-xl bg-blue-100 p-2.5 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><ReceiptText className="size-5" /></div><div><CardTitle>최종 정산 계산</CardTitle></div></div></CardHeader><CardContent className="space-y-5">
        <section className="hidden">
          <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">강사별 정산 배분</h3><Button type="button" variant="outline" size="sm" disabled={confirmed} onClick={() => patchDraft({ instructorAllocations: [...draft.instructorAllocations, { name: "", ratioPercent: 0 }] })}><Plus />강사 추가</Button></div>
          {draft.instructorAllocations.map((allocation, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]"><Input aria-label={`강사 ${index + 1} 이름`} disabled={confirmed} placeholder="강사명" value={allocation.name} onChange={(event) => patchDraft({ instructorAllocations: draft.instructorAllocations.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) })} /><Input aria-label={`강사 ${index + 1} 배분율`} disabled={confirmed} type="number" min="0" max="100" step="0.1" placeholder="배분율 (%)" value={allocation.ratioPercent} onChange={(event) => patchDraft({ instructorAllocations: draft.instructorAllocations.map((item, itemIndex) => itemIndex === index ? { ...item, ratioPercent: Number(event.target.value) } : item) })} /><Button type="button" variant="ghost" size="icon" disabled={confirmed} aria-label={`강사 ${index + 1} 삭제`} onClick={() => patchDraft({ instructorAllocations: draft.instructorAllocations.filter((_, itemIndex) => itemIndex !== index) })}><Trash2 /></Button></div>)}
          <div className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${allocationIsValid ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}><span>배분율 합계 {instructorPayouts.totalRatioPercent}%</span><span>강사 지급 합계 {currency(instructorPayouts.distributedAmount)}</span></div>
        </section>
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow><TableHead className="w-16 px-4 text-center">코드</TableHead><TableHead>항목</TableHead><TableHead className="text-right">금액</TableHead><TableHead className="min-w-52 px-4">계산식</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {calculationRows.map((row) => (
                <TableRow key={row.code} className={row.emphasized ? "bg-blue-50/70 dark:bg-blue-950/20" : row.detail ? "bg-muted/25" : ""}>
                  <TableCell className="px-4 text-center">
                    <span className={`inline-flex items-center justify-center rounded-lg font-bold ${row.detail ? "h-7 min-w-10 px-1.5 text-xs text-muted-foreground" : "size-8"} ${row.emphasized ? "bg-blue-600 text-white" : "bg-muted text-foreground"}`}>{row.code}</span>
                  </TableCell>
                  <TableCell className={row.emphasized ? "font-bold" : row.detail ? "pl-8 font-medium text-muted-foreground" : "font-medium"}>{row.label}</TableCell>
                  <TableCell className={`text-right tabular-nums ${row.emphasized ? "text-base font-bold text-blue-700 dark:text-blue-300" : row.detail ? "text-muted-foreground" : "font-medium"}`}>{currency(row.value)}</TableCell>
                  <TableCell className="px-4 font-mono text-xs text-muted-foreground">{row.formula}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {missingEvidence.length ? <Alert variant="destructive"><AlertTriangle /><AlertTitle>필수 증빙 미등록 {missingEvidence.length.toLocaleString("ko-KR")}건</AlertTitle><AlertDescription>{missingEvidence.map((cost) => cost.name).join(", ")}</AlertDescription></Alert> : null}
        {!confirmed ? <div><Label>예외 확정 사유</Label><Textarea className="mt-2" placeholder="필수 증빙 없이 확정해야 하는 사유를 기록하세요." value={draft.exceptionReason} onChange={(event) => patchDraft({ exceptionReason: event.target.value })} /></div> : draft.exceptionReason ? <Alert><AlertTitle>예외 확정 사유</AlertTitle><AlertDescription>{draft.exceptionReason}</AlertDescription></Alert> : null}
        <div className="flex flex-wrap justify-end gap-2 border-t pt-5">
          {!confirmed ? <Button variant="outline" onClick={() => void run(() => onSave(draft), "정산 정보를 저장했습니다.")} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}정산 정보 저장</Button> : null}
          <Button variant="outline" onClick={downloadDraft}><Download />JSON 저장</Button>
          <Button variant="outline" disabled={printing} onClick={() => void printStatement()}>{printing ? <Loader2 className="animate-spin" /> : <Printer />}정산서 인쇄/PDF</Button>
          {confirmed ? <Button variant="outline" disabled={busy} onClick={() => void onReopen()}>{busy ? <Loader2 className="animate-spin" /> : null}정산 확정 취소</Button> : <Button disabled={busy} onClick={() => void run(() => onConfirm(draft), "정산서를 확정했습니다.")}>{busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}정산 확정</Button>}
        </div>
      </CardContent></Card>
    </div>
  );
}
