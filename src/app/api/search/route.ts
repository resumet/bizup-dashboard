import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { configuredCourseOperationsWorkspaceId } from "@/lib/course-operations/server";
import { hasAdminAccess } from "@/lib/admin/access";
import { searchLabels, type SearchHit, type SearchType } from "@/lib/search/model";
import { courseQuestions } from "@/lib/dashboard/information-search";
import { hybridSearch } from "@/lib/search/hybrid";
import { searchQuestions } from "@/lib/search/questions";

const inputSchema = z.object({
  q: z.string().trim().max(150),
  types: z.array(z.enum(Object.keys(searchLabels) as [SearchType, ...SearchType[]])).max(7).optional(),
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
    const { data, error } = await admin.rpc("run_dashboard_search", {
      p_user: user.id, p_workspace: configuredCourseOperationsWorkspaceId() || null,
      p_query: q, p_types: types ?? null, p_limit: limit, p_links: links,
    });
    if (error || !data) throw error;
    if (data.status === 403) return respond({ message: "검색 권한이 없습니다." }, 403);
    if (data.status === 429) return respond({ message: "잠시 후 다시 검색해 주세요." }, 429);
    if (data.status !== 200) throw new Error("Search failed");
    const workspaceId: string = data.workspace_id;
    const membership = { workspace_id: workspaceId, role: data.role };
    const indexed = performance.now();
    const questions = data.result_mode === "refund_ranking" || !q || types?.every(t => ["link", "student", "document"].includes(t)) || (intents.length && intents.every(i => i.topic.column)) ? []
      : await searchQuestions(q, { admin, user, membership }, { supabase, user, workspaceId, isAdmin: hasAdminAccess(user.email, data.role) });
    const keywordHits = [...(data.results as SearchHit[]), ...questions.filter(h => !types || types.includes(h.source_type))];
    const enableSemantic = process.env.SEARCH_SEMANTIC_ENABLED === "true" && data.result_mode !== "refund_ranking"
      && (!types || types.some(t => t === "course" || t === "schedule" || t === "document"));
    const result = await hybridSearch(keywordHits, q, limit, enableSemantic ? async sanitized => {
      const { lookupSemanticHits } = await import("@/lib/search/embeddings-server");
      return lookupSemanticHits(admin, user.id, workspaceId, types, limit, sanitized);
    } : undefined);
    const timing = [
      `auth;dur=${(authenticated-started).toFixed(1)}`,
      `search;dur=${(indexed-authenticated).toFixed(1)}`,
      `context;dur=${(performance.now()-indexed).toFixed(1)}`,
    ].join(", ");
    return respond(result, 200, timing);
  } catch {
    return respond({ message: "검색 결과를 불러오지 못했습니다." }, 500);
  }
}
