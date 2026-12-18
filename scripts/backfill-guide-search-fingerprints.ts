import { createAdminClient } from "../src/lib/supabase/admin";
import { repairGuideSearchBodies } from "../src/lib/search/repair-guide-bodies";

repairGuideSearchBodies(createAdminClient()).then(result => console.log(JSON.stringify(result))).catch(() => {
  console.error("HTML 안내 문서 검색 본문을 복구하지 못했습니다.");
  process.exitCode = 1;
});
