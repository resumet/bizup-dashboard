import "server-only";
import { buildClosingPayerIndex } from "@/lib/course-operations/closing-report-payers";
import { loadPaidRosterSnapshot } from "@/lib/course-orders/server";
import { sanitizeSettlementStatementDraft } from "@/lib/course-settlements/statement";
import { allPages } from "@/lib/instructors/performance-data";
import { youtubeExpenseField } from "@/lib/instructors/youtube-attribution";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
type Fees = { appearanceFee: number; rsFee: number; paidAdSpend: number | null };
type Cost = { category: string; name: string; amount: number; kind?: string | null };
type Sources = {
  id: string;
  free: { applicant_count: number; paid_landing_applicant_count: number } | null;
  project: { id: string; costs: unknown; confirmedAt: string | null } | null;
  orders: { id: string }[];
  imports: { id: string }[];
  jobs: { id: string }[];
};

export type SalesFinance = {
  freeStudents: number | null;
  rosterLandingLeads: number | null;
  revenue: number | null;
  paidStudents: number | null;
  appearanceFee: number | null;
  rsFee: number | null;
  paidAdSpend: number | null;
};

function addFee(totals: Fees, cost: Cost) {
  const field = youtubeExpenseField(cost.category, cost.name, cost.kind);
  // The stored gross amount includes VAT on appearance fees and the included RS payers.
  if (field) totals[field] += cost.amount;
  const legacy = ["", "CUSTOM", "LEGACY", "MIGRATED"].includes(cost.category);
  const name = cost.name?.normalize("NFKC").replace(/\s/gu, "");
  // AD_OPERATION is the agency's fee. Older ledgers also used a plain 광고비 entry for media spend.
  if (cost.category === "GOOGLE_AD" || cost.category === "META_AD"
    || (legacy && /^(?:(?:구글|메타|google|meta)[·+/,&]?)*광고(?:비|비용)$/iu.test(name))) {
    totals.paidAdSpend = (totals.paidAdSpend ?? 0) + cost.amount;
  }
}

async function paidFees(admin: Admin, sources: Sources[]) {
  const totals = new Map<string, Fees>();
  const projectCourses = new Map(sources.flatMap(row => row.project ? [[row.project.id, row.id] as const] : []));
  if (projectCourses.size) {
    const snapshots = await allPages<Cost & { settlement_id: string }>((from, to) => admin.from("settlement_cost_snapshots")
      .select("settlement_id,name:cost_snapshot->>name,category:cost_snapshot->>categoryCode,amount:cost_snapshot->grossAmount,kind:cost_snapshot->calculationDetails->>kind")
      .in("settlement_id", [...projectCourses.keys()]).order("id").range(from, to)
      .returns<(Cost & { settlement_id: string })[]>());
    for (const cost of snapshots) {
      const id = projectCourses.get(cost.settlement_id)!;
      const fees = totals.get(id) ?? { appearanceFee: 0, rsFee: 0, paidAdSpend: null };
      addFee(fees, cost);
      totals.set(id, fees);
    }
  }
  for (const { id, project } of sources) {
    if (totals.has(id) || !project?.confirmedAt) continue;
    const draft = sanitizeSettlementStatementDraft({ ...project, costs: Array.isArray(project.costs) ? project.costs : [] }, "");
    const fees: Fees = { appearanceFee: 0, rsFee: 0, paidAdSpend: null };
    for (const cost of draft.costs) addFee(fees, { category: "LEGACY", name: cost.name, amount: cost.amount });
    totals.set(id, fees);
  }
  const liveCourseIds = sources.filter(row => !totals.has(row.id)).map(row => row.id);
  if (liveCourseIds.length) {
    const costs = await allPages<Cost & { course_id: string }>((from, to) => admin.from("course_costs")
      .select("course_id,category:category_code,name,amount:gross_amount,kind:calculation_details->>kind")
      .in("course_id", liveCourseIds)
      .eq("status", "PAID").eq("include_in_settlement", true).is("deleted_at", null).order("id").range(from, to));
    for (const cost of costs) {
      const fees = totals.get(cost.course_id) ?? { appearanceFee: 0, rsFee: 0, paidAdSpend: null };
      addFee(fees, cost);
      totals.set(cost.course_id, fees);
    }
  }
  return totals;
}

async function paymentsByCourse(admin: Admin, userId: string, sources: Sources[]) {
  const totals = new Map<string, Pick<SalesFinance, "paidStudents" | "revenue">>();
  const payable = sources.filter(row => row.orders.length || row.jobs.length || row.imports.length);
  // A snapshot includes the current roster and superseded order keys. Only load it for courses with payment sources.
  for (let index = 0; index < payable.length; index += 4) {
    await Promise.all(payable.slice(index, index + 4).map(async ({ id }) => {
      const snapshot = await loadPaidRosterSnapshot(admin, id, userId);
      const { totalRevenue, revenueByPayer, unidentifiedPayments } = buildClosingPayerIndex(snapshot);
      totals.set(id, {
        revenue: totalRevenue,
        paidStudents: unidentifiedPayments ? null : [...revenueByPayer.values()].filter(amount => amount > 0).length,
      });
    }));
  }
  return totals;
}

export async function loadSalesFinances(admin: Admin, workspaceId: string, userId: string, courseIds: readonly string[]) {
  const totals = new Map<string, SalesFinance>();
  const ids = [...new Set(courseIds)];
  for (let start = 0; start < ids.length; start += 50) {
    const batch = ids.slice(start, start + 50);
    const { data, error } = await admin.from("courses").select([
      "id,workspaces!inner(workspace_members!inner(user_id)),free:course_free_students(applicant_count,paid_landing_applicant_count)",
      "project:course_settlement_projects(id,costs:statement_draft->costs,confirmedAt:statement_draft->>confirmedAt)",
      "orders:course_orders(id),imports:course_order_imports(id),jobs:course_jobs(id)",
    ].join(",")).eq("workspace_id", workspaceId).eq("workspaces.workspace_members.user_id", userId)
      .eq("project.workspace_id", workspaceId).in("id", batch).eq("jobs.is_order_roster", true)
      .limit(1, { referencedTable: "orders" }).limit(1, { referencedTable: "imports" })
      .returns<Sources[]>();
    if (error || !data || data.length !== batch.length) {
      throw new Error("강의 매출 자료를 불러오지 못했습니다.", { cause: error });
    }
    const [payments, fees] = await Promise.all([paymentsByCourse(admin, userId, data), paidFees(admin, data)]);
    for (const row of data) {
      const payment = payments.get(row.id), fee = fees.get(row.id);
      totals.set(row.id, {
        freeStudents: row.free?.applicant_count ?? null, rosterLandingLeads: row.free?.paid_landing_applicant_count ?? null,
        revenue: payment?.revenue ?? null, paidStudents: payment?.paidStudents ?? null,
        appearanceFee: fee?.appearanceFee ?? null, rsFee: fee?.rsFee ?? null, paidAdSpend: fee?.paidAdSpend ?? null,
      });
    }
  }
  return totals;
}
