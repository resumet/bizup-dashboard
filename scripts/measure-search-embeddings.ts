import { createAdminClient } from "../src/lib/supabase/admin";
import { prepareSourceChunks, type SearchSourceInput } from "../src/lib/search/document-input";
import { readEmbeddingNameMask } from "../src/lib/search/embedding-names-server";

type Source = SearchSourceInput & { generation: string; kind: string };

async function main() {
  const db = createAdminClient();
  let workspace = process.env.PRIMARY_WORKSPACE_ID?.trim() || process.env.COURSE_INTAKE_WORKSPACE_ID?.trim();
  if (!workspace) {
    const { data, error } = await db.from("workspaces").select("id").eq("is_primary", true).single();
    if (error || !data?.id) throw new Error("기본 워크스페이스를 확인할 수 없습니다.");
    workspace = String(data.id);
  }

  const totals = new Map<string, { records: number; skipped: number; chunks: number; characters: number }>();
  let after: string | null = null;
  const pageSize = 10;
  const mask = await readEmbeddingNameMask(db, workspace, null);
  do {
    const { data, error }: { data: Source[] | null; error: unknown } = await db.rpc("read_search_source_batch", {
      p_workspace: workspace, p_after: after, p_limit: pageSize,
    });
    if (error || !Array.isArray(data)) throw new Error("검색 원본을 읽을 수 없습니다.");
    for (const source of data) {
      const total = totals.get(source.kind) ?? { records: 0, skipped: 0, chunks: 0, characters: 0 };
      const chunks = prepareSourceChunks(source, mask);
      total.records++;
      if (!chunks.length) total.skipped++;
      total.chunks += chunks.length;
      for (const chunk of chunks) total.characters += Array.from(chunk).length;
      totals.set(source.kind, total);
    }
    after = data.length === pageSize ? data[data.length - 1].generation : null;
  } while (after);
  console.table([...totals].sort(([a], [b]) => a.localeCompare(b)).map(([source, total]) => ({ source, ...total })));
}

main().catch(() => {
  console.error("검색 자료 분량 집계에 실패했습니다.");
  process.exitCode = 1;
});
