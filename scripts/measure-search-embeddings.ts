import { createAdminClient } from "../src/lib/supabase/admin";
import { prepareEmbeddingChunks } from "../src/lib/search/privacy";

const sources = [
  { table: "courses", fields: ["name", "course_differentiation"], names: ["instructor_name", "instructor_nickname"] },
  { table: "shared_calendar_events", fields: ["title", "event_date", "notes"], names: [] },
  { table: "workspace_notes", fields: ["search_text"], names: ["author_name"] },
] as const;

// Count locally from the original fields so a chunk boundary never splits an
// identifier before masking. Neither document text nor sample rows are logged.
async function main() {
  const db = createAdminClient();
  let workspace = process.env.PRIMARY_WORKSPACE_ID?.trim() || process.env.COURSE_INTAKE_WORKSPACE_ID?.trim();
  if (!workspace) {
    const { data, error } = await db.from("workspaces").select("id").eq("is_primary", true).single();
    if (error || !data?.id) throw new Error("기본 워크스페이스를 확인할 수 없습니다.");
    workspace = String(data.id);
  }

  const totals = [];
  for (const { table, fields, names } of sources) {
    const total = { source: table, records: 0, skipped: 0, chunks: 0, characters: 0 };
    const columns = ["id", ...fields, ...names].join(",");
    let cursor: string | undefined;
    do {
      let query = db.from(table).select(columns).eq("workspace_id", workspace).order("id").limit(100);
      if (cursor) query = query.gt("id", cursor);
      const { data, error } = await query.returns<Record<string, string | null>[]>();
      if (error || !data) throw new Error(table + " 자료를 읽을 수 없습니다.");
      for (const record of data) {
        const source = fields.map(field => record[field]).filter(Boolean).join("\n");
        const identifiers = names.map(field => record[field] ?? "");
        const chunks = prepareEmbeddingChunks(source, identifiers);
        total.records++;
        if (!chunks.length) total.skipped++;
        total.chunks += chunks.length;
        for (const chunk of chunks) total.characters += Array.from(chunk).length;
      }
      cursor = data.length === 100 ? data.at(-1)?.id ?? undefined : undefined;
    } while (cursor);
    totals.push(total);
  }
  console.table(totals);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "검색 자료 분량 집계에 실패했습니다.");
  process.exitCode = 1;
});
