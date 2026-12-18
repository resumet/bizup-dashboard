import { secureStringEqual } from "@/lib/course-intake/auth";
import { embeddingSettings, indexSearchBatch } from "@/lib/search/embeddings-server";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (process.env.SEARCH_SEMANTIC_ENABLED !== "true") return new Response(null, { status: 204, headers });
  const secret = process.env.CRON_SECRET;
  if (!secret || !secureStringEqual(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    return new Response(null, { status: 401, headers });
  }
  try {
    const settings = embeddingSettings();
    if (!settings) return new Response(null, { status: 204, headers });
    const result = await indexSearchBatch(createAdminClient(), settings, 25);
    return Response.json(result, { status: result.deferred ? 503 : 200, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
