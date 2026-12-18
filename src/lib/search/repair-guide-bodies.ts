import "server-only";
import type { createAdminClient } from "../supabase/admin";
import { guideHtmlSearchFields } from "./document-input";

export async function repairGuideSearchBodies(db: ReturnType<typeof createAdminClient>) {
  let after: string | undefined;
  let updated = 0;
  let changedDuringRead = 0;
  for (;;) {
    let query = db.from("workspace_guide_pages").select("id,version,html_source")
      .eq("editor_mode", "html").is("html_visible_text", null).order("id").limit(10);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error || !data) throw new Error("HTML 안내 문서를 조회하지 못했습니다.");
    for (const guide of data) {
      const fields = guideHtmlSearchFields(guide.html_source);
      const write = await db.rpc("repair_guide_search_body", {
        p_id: guide.id, p_version: guide.version, p_fingerprint: fields.html_search_fingerprint,
        p_visible_text: fields.html_visible_text,
      });
      if (write.error) throw new Error("HTML 안내 문서의 검색 본문을 저장하지 못했습니다.");
      if (write.data) updated++;
      else changedDuringRead++;
    }
    if (data.length < 10) return { updated, changedDuringRead };
    after = data[data.length - 1].id;
  }
}
