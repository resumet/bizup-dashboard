import "server-only";
import { sanitizeSettlementStatementDraft } from "@/lib/course-settlements/statement";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { Expense } from "./youtube-attribution";

type Admin = ReturnType<typeof createAdminClient>;

export async function allPages<T>(load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await load(from, from + 499);
    if (error) throw new Error("성과 자료를 조회하지 못했습니다.", { cause: error });
    rows.push(...data ?? []);
    if (!data || data.length < 500) return rows;
  }
}

export async function courseSettlementCosts(admin: Admin, workspaceId: string, courseId: string): Promise<Expense[]> {
  const project = await admin.from("course_settlement_projects").select("id,statement_draft")
    .eq("workspace_id", workspaceId).eq("course_id", courseId).order("updated_at", { ascending: false }).order("id").limit(1).maybeSingle();
  if (project.error) throw new Error("강의 정산서를 불러오지 못했습니다.", { cause: project.error });
  if (project.data) {
    const settlementId = project.data.id;
    const snapshots = await allPages<{ cost_snapshot: Expense }>((a, b) => admin.from("settlement_cost_snapshots")
      .select("cost_snapshot").eq("settlement_id", settlementId).order("id").range(a, b));
    if (snapshots.length) return snapshots.map(row => row.cost_snapshot);
    const legacy = sanitizeSettlementStatementDraft(project.data.statement_draft, "");
    if (legacy.confirmedAt) {
      return legacy.costs.map(cost => ({ name: cost.name, categoryCode: "LEGACY", managerName: cost.manager, grossAmount: cost.amount }));
    }
  }
  return allPages<Expense>((a, b) => admin.from("course_costs")
    .select("name,categoryCode:category_code,managerName:manager_name,grossAmount:gross_amount,calculationDetails:calculation_details")
    .eq("course_id", courseId).eq("status", "PAID").eq("include_in_settlement", true).is("deleted_at", null).order("id").range(a, b));
}

export async function courseYoutubeAppearances(admin: Admin, courseId: string) {
  const appearances = await allPages<{
    channel_name: string; video_url: string; upload_date: string | null; filming_date: string | null; filming_confirmed: boolean; landing_utm: string;
  }>((a, b) => admin.from("course_youtube_appearances")
    .select("channel_name,video_url,upload_date,filming_date,filming_confirmed,landing_utm")
    .eq("course_id", courseId).eq("request_status", "confirmed").order("id").range(a, b));
  const date = toKoreaDate(new Date().toISOString());
  return appearances.filter(ch => ch.video_url || (ch.upload_date && ch.upload_date <= date) || (ch.filming_confirmed && ch.filming_date && ch.filming_date <= date));
}
