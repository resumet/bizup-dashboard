import { z } from "zod";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { configuredCourseOperationsWorkspaceId } from "@/lib/course-operations/server";
import { hasAdminAccess, isSuperAdminEmail, SUPER_ADMIN_EMAIL } from "@/lib/admin/access";
import { searchLabels, type SearchHit, type SearchType } from "@/lib/search/model";
import { calendarQuestion, courseQuestions } from "@/lib/dashboard/information-search";
import { hybridSearch } from "@/lib/search/hybrid";
import { COURSE_STATUSES } from "@/lib/course-operations/course-status";
import { koreaToday } from "@/lib/shared-calendar/calendar";
import { calendarResultUrl } from "@/lib/shared-calendar/search-destination";

const inputSchema = z.object({
  q: z.string().trim().max(150),
  types: z.array(z.enum(Object.keys(searchLabels) as [SearchType, ...SearchType[]])).max(Object.keys(searchLabels).length).optional(),
  limit: z.number().int().min(1).max(100).default(20),
}).strict();
const respond = (body: unknown, status = 200, timing?: string) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie", ...(timing && { "Server-Timing": timing }) },
});

export async function GET() {
  const { dashboardSearchMenu } = await import("@/lib/dashboard/search-bootstrap-server");
  return dashboardSearchMenu();
}

export async function POST(request: Request) {
  try {
    const started = performance.now();
    const supabase = await createClient();
    const user = await getAuthenticatedUser(supabase);
    const authenticated = performance.now();
    if (!user) return respond({ message: "로그인이 필요합니다." }, 401);
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return respond({ message: "검색 조건을 확인해 주세요." }, 400);
    const { q, types, limit } = parsed.data;
    const admin = createAdminClient();
    const intents = courseQuestions(q);
    const links = intents.flatMap(({ topic, subject, cohort }) => topic.column
      ? [{ col: topic.column, label: topic.label, subject, cohort: cohort ?? null }] : []);
    const calendarRange = calendarQuestion(q, koreaToday());
    const dates = !types || types.includes("schedule") ? calendarRange : null;
    const navigation = calendarRange ? [] : intents.filter(({ topic }) => !topic.column && (
      !types || (topic.kind === "instructor" ? types.includes("teacher") || types.includes("course") : types.includes("course_info"))
    ));
    const args = {
      p_user: user.id, p_workspace: configuredCourseOperationsWorkspaceId() || null,
      p_query: q, p_types: types ?? null, p_limit: limit, p_links: links,
    };
    const { data, error } = navigation.length ? await admin.rpc("run_dashboard_search_with_context", {
      ...args, p_subject: navigation[0].subject, p_cohort: navigation[0].cohort ?? null, p_statuses: COURSE_STATUSES,
      p_include_channels: navigation.some(({ topic }) => topic.kind === "youtube"),
      p_include_instructors: navigation.some(({ topic }) => topic.kind === "instructor"),
    }) : await admin.rpc("run_dashboard_search", args);
    if (error || !data) throw error;
    if (data.status === 403) return respond({ message: "검색 권한이 없습니다." }, 403);
    if (data.status === 429) return respond({ message: "잠시 후 다시 검색해 주세요." }, 429);
    if (data.status !== 200) throw new Error("Search failed");
    const workspaceId: string = data.workspace_id;
    const membership = { workspace_id: workspaceId, role: data.role };
    const indexed = performance.now();
    const needQuestions = data.result_mode !== "refund_ranking" && (dates || navigation.length);
    const questionResults = needQuestions
      ? import("@/lib/search/questions").then(({ searchQuestions }) => searchQuestions(
        navigation, dates, data, { admin, user, membership },
        { supabase, user, workspaceId, isAdmin: hasAdminAccess(user.email, data.role) },
      ))
      : Promise.resolve([]);
    const linkResults = typeof data.common_link_revision === "string"
      ? import("@/lib/search/common-links").then(({ searchCommonLinks }) => searchCommonLinks(q, data.common_link_revision, undefined, {
        entries: data.common_link_entries,
        onLoad: entries => after(async () => {
          const { error } = await admin.rpc("save_search_common_link_catalog", {
            p_revision: data.common_link_revision, p_entries: entries,
          });
          if (error) console.warn("공통 링크 검색 캐시를 갱신하지 못했습니다.");
        }),
      }))
        .catch(() => null)
      : Promise.resolve([]);
    // Read ledger rows as the signed-in user so the original RLS policies also
    // apply to joined courses and counterparties. The main RPC already checked the request limit.
    const ledgerResults = q && data.result_mode !== "refund_ranking" && (!types || types.includes("ledger"))
      ? Promise.resolve(supabase.rpc("search_cash_ledger_entries", { p_workspace: workspaceId, p_query: q, p_limit: limit }))
        .then(({ data: rows, error }) => !error && Array.isArray(rows) ? rows as SearchHit[] : null)
        .catch(() => null)
      : Promise.resolve([]);
    const supplyResults = q && data.result_mode !== "refund_ranking" && (!types || types.includes("supply"))
      ? Promise.resolve(admin.rpc("search_supply_requests", {
        p_user: user.id, p_workspace: workspaceId, p_super_admin: isSuperAdminEmail(user.email), p_query: q, p_limit: limit,
      })).then(({ data: rows, error }) => !error && Array.isArray(rows) ? rows as SearchHit[] : null)
        .catch(() => null)
      : Promise.resolve([]);
    const workdayResults = q && data.result_mode !== "refund_ranking" && (!types || types.includes("workday"))
      ? Promise.resolve(admin.rpc("search_workday_records", {
        p_user: user.id, p_workspace: workspaceId, p_super_admin_email: SUPER_ADMIN_EMAIL, p_query: q, p_limit: limit,
      })).then(({ data: rows, error }) => !error && Array.isArray(rows) ? rows as SearchHit[] : null)
        .catch(() => null)
      : Promise.resolve([]);
    const [questions, sharedLinks, ledger, supplies, workday] = await Promise.all([
      questionResults, linkResults, ledgerResults, supplyResults, workdayResults,
    ]);
    const templateHits: SearchHit[] = Array.isArray(data.template_hits) ? data.template_hits : [];
    const keywordHits = [...(data.results as SearchHit[]), ...templateHits, ...(sharedLinks ?? []), ...(ledger ?? []), ...(supplies ?? []), ...(workday ?? []),
      ...questions.filter(h => !types || types.includes(h.source_type))];
    // A resolved destination question already identifies the exact course link.
    const semanticTypes = (types ?? Object.keys(searchLabels) as SearchType[]).filter(t =>
      t === "course" || t === "course_info" || t === "schedule" || t === "document" || t === "teacher" || t === "student" || (t === "link" && links.length === 0));
    const enableSemantic = process.env.SEARCH_SEMANTIC_ENABLED === "true" && data.result_mode !== "refund_ranking"
      && semanticTypes.length > 0 && ledger !== null && supplies !== null && workday !== null;
    const result = await hybridSearch(keywordHits, q, limit, enableSemantic ? async sanitized => {
      const { lookupSemanticHits } = await import("@/lib/search/embeddings-server");
      return lookupSemanticHits(admin, user.id, workspaceId, semanticTypes, limit, sanitized);
    } : undefined);
    result.results = result.results.map(hit => hit.source_type === "schedule"
      ? { ...hit, url: calendarResultUrl(hit.source_id, hit.url) } : hit);
    const timing = [
      `auth;dur=${(authenticated-started).toFixed(1)}`,
      `search;dur=${(indexed-authenticated).toFixed(1)}`,
      `context;dur=${(performance.now()-indexed).toFixed(1)}`,
    ].join(", ");
    return respond({ ...result, ...(sharedLinks === null && { commonLinksUnavailable: true }),
      ...(ledger === null && { ledgerUnavailable: true }), ...(supplies === null && { supplyUnavailable: true }),
      ...(workday === null && { workdayUnavailable: true }) }, 200, timing);
  } catch {
    return respond({ message: "검색 결과를 불러오지 못했습니다." }, 500);
  }
}
