import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createEmbeddingNameMask } from "./privacy";

export async function readEmbeddingNameMask(db: SupabaseClient, workspace: string, text: string | null) {
  const { data, error } = await db.rpc("search_embedding_mask_names", { p_workspace: workspace, p_text: text });
  if (error || !Array.isArray(data) || !data.every(name => typeof name === "string")) {
    throw new Error("검색 자료의 이름 마스킹 정보를 확인할 수 없습니다.");
  }
  return createEmbeddingNameMask(data);
}
