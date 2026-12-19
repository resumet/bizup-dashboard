import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { summarizeCourseOrderOverview } from "@/lib/course-orders/filter";
import { loadManualCashSummary } from "./manual-cash-server";
import { calculateCostSettlement, roundWon, type CostBurden } from "./engine";
import { estimatedSettlementFees } from "@/lib/tools/settlement-calculator";
import { sanitizeSettlementStatementDraft } from "./statement";

async function loadOrderRevenue(admin: SupabaseClient, courseId: string) {
  let cents = 0;
  let paymentCount = 0;
  for (let start = 0; ; start += 1000) {
    const { data, error } = await admin.from("course_orders").select("status,current_amount,payment_amount,refund_amount")
      .eq("course_id", courseId).order("id").range(start, start + 999);
    if (error) throw new Error("주문 매출을 불러오지 못했습니다.");
    const rows = (data ?? []).map(row => ({
      status: row.status, currentAmount: Number(row.current_amount),
      paymentAmount: Number(row.payment_amount), refundAmount: Number(row.refund_amount),
    }));
    const overview = summarizeCourseOrderOverview(rows);
    cents += Math.round(overview.totalRevenueAmount * 100);
    paymentCount += overview.completedCount + overview.partialRefundCount;
    if (rows.length < 1000) return { amount: cents / 100, paymentCount };
  }
}

async function loadAppliedCosts(admin: SupabaseClient, courseId: string) {
  const costs: { burden: CostBurden; amount: number; companyShareAmount: number; instructorShareAmount: number; categoryCode: string; name: string }[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await admin.from("course_costs")
      .select("name,burden_type,gross_amount,company_share_amount,instructor_share_amount,category_code")
      .eq("course_id", courseId).is("deleted_at", null).eq("status", "PAID").eq("include_in_settlement", true)
      .order("id").range(start, start + 999);
    if (error) throw new Error("정산 반영 비용을 불러오지 못했습니다.");
    for (const row of data ?? []) costs.push({
      burden: row.burden_type === "INSTRUCTOR" ? "instructor" : row.burden_type === "SHARED" ? "shared" : "company",
      amount: Number(row.gross_amount),
      companyShareAmount: Number(row.company_share_amount), instructorShareAmount: Number(row.instructor_share_amount),
      categoryCode: String(row.category_code ?? ""),
      name: String(row.name ?? "").trim(),
    });
    if (!data || data.length < 1000) return costs;
  }
}

export async function loadPreliminarySettlement(admin: SupabaseClient, courseId: string, workspaceId: string) {
  return (await loadSettlementEstimate(admin, courseId, workspaceId)).settlement;
}

/** Totals shown for completed courses in the course list, from the same preliminary settlement. */
export async function loadCourseSettlementOverview(admin: SupabaseClient, courseId: string, workspaceId: string) {
  const { settlement, paymentCount } = await loadSettlementEstimate(admin, courseId, workspaceId);
  return {
    paymentCount,
    sales: settlement.totalSales,
    cost: settlement.costs.instructor + settlement.costs.company + settlement.costs.shared,
    instructorSettlement: settlement.instructorFinal,
    companySettlement: settlement.companyFinal,
  };
}

export type CourseSettlementOverview = Awaited<ReturnType<typeof loadCourseSettlementOverview>>;

async function loadSettlementEstimate(admin: SupabaseClient, courseId: string, workspaceId: string) {
  const [orders, cash, costs, project] = await Promise.all([
    loadOrderRevenue(admin, courseId),
    loadManualCashSummary(admin, courseId),
    loadAppliedCosts(admin, courseId),
    admin.from("course_settlement_projects").select("statement_draft").eq("course_id", courseId)
      .eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (project.error) throw new Error("정산 배분율을 불러오지 못했습니다.");
  const orderRevenue = orders.amount;
  const draft = sanitizeSettlementStatementDraft(project.data?.statement_draft, "");
  const fees = estimatedSettlementFees(orderRevenue);
  const targetCost = costs
    .filter(cost => cost.burden === "shared" && ["GOOGLE_AD", "META_AD", "YOUTUBE_RS"].includes(cost.categoryCode))
    .reduce((total, cost) => total + cost.amount, 0);
  const targetCostItems = costs
    .filter(cost => cost.burden === "shared" && ["GOOGLE_AD", "META_AD", "YOUTUBE_RS"].includes(cost.categoryCode))
    .reduce((items, cost) => {
      const label = cost.categoryCode === "GOOGLE_AD" ? "구글광고비"
        : cost.categoryCode === "META_AD" ? "메타광고비"
          : cost.name || "유튜브 RS 비용";
      const existing = items.find(item => item.label === label);
      if (existing) existing.amount += cost.amount;
      else items.push({ label, amount: cost.amount });
      return items;
    }, [] as { label: string; amount: number }[]);
  const settlement = calculateCostSettlement({
    totalSales: orderRevenue, manualCashSales: cash.amount, costs, instructorRatioPercent: draft.instructorRatioPercent,
    pgFee: roundWon(fees.pg), novaFee: roundWon(fees.fee), settlementTargetCost: roundWon(targetCost), settlementTargetCostItems: targetCostItems,
  });
  return { settlement, paymentCount: orders.paymentCount + cash.paymentCount };
}
