import { createAdminClient } from "../src/lib/supabase/admin";
import { guideHtmlFingerprint } from "../src/lib/search/document-input";

async function main() {
  const db = createAdminClient();
  let after: string | undefined;
  let updated = 0;
  let changedDuringRead = 0;
  for (;;) {
    let query = db.from("workspace_guide_pages").select("id,version,html_source,html_search_fingerprint")
      .eq("editor_mode", "html").order("id").limit(10);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error || !data) throw new Error("HTML 안내 문서를 조회하지 못했습니다.");
    for (const guide of data) {
      const fingerprint = guideHtmlFingerprint(guide.html_source);
      if (guide.html_search_fingerprint === fingerprint) continue;
      const write = await db.from("workspace_guide_pages").update({ html_search_fingerprint: fingerprint })
        .eq("id", guide.id).eq("editor_mode", "html").eq("version", guide.version).select("id").maybeSingle();
      if (write.error) throw new Error("HTML 안내 문서의 검색 지문을 저장하지 못했습니다.");
      if (write.data) updated++;
      else changedDuringRead++;
    }
    if (data.length < 10) break;
    after = data[data.length - 1].id;
  }
  console.log(JSON.stringify({ updated, changedDuringRead }));
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "검색 지문을 갱신하지 못했습니다.");
  process.exitCode = 1;
});
