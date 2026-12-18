import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SemanticHit } from "./hybrid";
import type { SearchType } from "./model";
import { prepareSourceChunks, type SearchSourceInput } from "./document-input";
import { readEmbeddingNameMask } from "./embedding-names-server";
import { prepareEmbeddingText } from "./privacy";

export function embeddingSettings() {
  if (process.env.SEARCH_SEMANTIC_ENABLED !== "true") return null;
  const apiKey = process.env.SEARCH_EMBEDDING_API_KEY?.trim();
  const project = process.env.SEARCH_EMBEDDING_PROJECT?.trim();
  const workspace = process.env.SEARCH_EMBEDDING_WORKSPACE_ID?.trim();
  const model = process.env.SEARCH_EMBEDDING_MODEL?.trim() || "text-embedding-3-small";
  const dimensions = Number(process.env.SEARCH_EMBEDDING_DIMENSIONS || 1536);
  if (!apiKey || !project || !workspace || !Number.isInteger(dimensions) || dimensions < 1 || dimensions > 16000) {
    throw new Error("의미 검색 설정을 확인해 주세요.");
  }
  return { apiKey, project, workspace, model, dimensions };
}

type Settings = NonNullable<ReturnType<typeof embeddingSettings>>;
type Provider = (settings: Settings, inputs: string[], timeout: number) => Promise<number[][]>;

async function requestVectors(settings: Settings, inputs: string[], timeout: number): Promise<number[][]> {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: "Bearer " + settings.apiKey, "OpenAI-Project": settings.project, "Content-Type": "application/json" },
    body: JSON.stringify({ model: settings.model, dimensions: settings.dimensions, input: inputs, encoding_format: "float" }),
    signal: AbortSignal.timeout(timeout), cache: "no-store",
  });
  if (!response.ok) throw new Error("임베딩을 생성할 수 없습니다.");
  const body = await response.json() as { data: {index: number; embedding: number[]}[] };
  const sorted = body.data.sort((a, b) => a.index - b.index);
  if (sorted.length !== inputs.length || sorted.some((row, i) => row.index !== i || !Array.isArray(row.embedding)
    || row.embedding.length !== settings.dimensions || !row.embedding.every(Number.isFinite))) {
    throw new Error("임베딩 응답을 확인할 수 없습니다.");
  }
  return sorted.map(row => row.embedding);
}

export async function lookupSemanticHits(db: SupabaseClient, user: string, workspace: string, types: SearchType[] | undefined,
  limit: number, sanitized: string): Promise<SemanticHit[]> {
  const settings = embeddingSettings();
  if (!settings || settings.workspace !== workspace) return [];
  const scope = { p_user: user, p_workspace: workspace, p_model: settings.model, p_dimensions: settings.dimensions, p_types: types ?? null };
  const readiness = await db.rpc("search_vectors_ready", scope);
  if (readiness.error) throw new Error("의미 검색 색인을 확인할 수 없습니다.");
  if (!readiness.data) return [];
  const mask = await readEmbeddingNameMask(db, workspace, sanitized);
  const input = prepareEmbeddingText(sanitized, [], mask);
  if (!input) return [];
  const [vector] = await requestVectors(settings, [input], 1500);
  const { data, error } = await db.rpc("match_search", { ...scope, p_vector: JSON.stringify(vector), p_limit: limit, p_min_similarity: 0.45 });
  if (error) throw new Error("의미 검색 조회에 실패했습니다.");
  return data ?? [];
}

type Claimed = SearchSourceInput & { generation: string; token: string };
export async function indexSearchBatch(db: SupabaseClient, settings: Settings, limit: number, provide: Provider = requestVectors) {
  const totals = { saved: 0, superseded: 0, deferred: 0 };
  for (let i = 0; i < limit; i++) {
    const claim = await db.rpc("claim_search_source_v2", { p_workspace: settings.workspace, p_model: settings.model, p_dimensions: settings.dimensions });
    if (claim.error) throw new Error("색인 대상을 조회할 수 없습니다.");
    const source: Claimed | undefined = claim.data?.[0];
    if (!source) break;
    try {
      // A newly claimed source can mention people added after the previous claim.
      const mask = await readEmbeddingNameMask(db, settings.workspace, null);
      const chunks = prepareSourceChunks(source, mask);
      const vectors: number[][] = [];
      for (let start = 0; start < chunks.length; start += 16) {
        vectors.push(...await provide(settings, chunks.slice(start, start + 16), 15000));
      }
      const { data: saved, error } = await db.rpc("save_search_vectors", { p_generation: source.generation, p_model: settings.model,
        p_dimensions: settings.dimensions, p_vectors: vectors });
      if (error) throw new Error("색인을 저장할 수 없습니다.");
      if (saved) totals.saved++;
      else totals.superseded++;
    } catch {
      const { error } = await db.rpc("defer_search_source", { p_token: source.token });
      if (error) throw new Error("색인 재시도를 등록할 수 없습니다.");
      totals.deferred++;
      // Shared provider or project failures should not exhaust an entire batch.
      break;
    }
  }
  return totals;
}
