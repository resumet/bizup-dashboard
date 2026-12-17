import { createAdminClient } from "../src/lib/supabase/admin";
import { embeddingSettings, indexSearchBatch } from "../src/lib/search/embeddings-server";

async function main() {
  const settings = embeddingSettings();
  if (!settings) {
    console.log("의미 검색이 꺼져 있습니다. 외부 요청 0건.");
    return;
  }
  const limit = Number(process.argv[2] ?? "10");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("배치 크기는 1~100 사이 정수로 입력해 주세요.");
  const result = await indexSearchBatch(createAdminClient(), settings, limit);
  console.log(result);
  if (result.deferred) process.exitCode = 1;
}

main().catch(() => {
  console.error("검색 색인 작업에 실패했습니다. 설정과 데이터베이스 연결을 확인해 주세요.");
  process.exitCode = 1;
});
