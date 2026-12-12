import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { courseChatFormConfigSchema, loadCourseChatFormConfig, saveCourseChatFormConfig } from "./course-chat-form-config";
import type { createAdminClient } from "@/lib/supabase/admin";

test("공용 설문 연결 정보는 워크스페이스별로 암호화하고 다른 워크스페이스에서 재사용할 수 없다", async () => {
  const records = new Map<string, string>();
  const admin = { storage: {
    getBucket: async () => ({ data: { public: false }, error: null }),
    from: () => ({
      download: async (path: string) => records.has(path) ? { data: new Blob([records.get(path)!]) } : { error: { statusCode: "404", message: "Object not found" } },
      upload: async (path: string, data: string) => { records.set(path, data); return { error: null }; },
    }),
  } } as unknown as ReturnType<typeof createAdminClient>;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-service-key";
  try {
    const workspace = randomUUID(), other = randomUUID();
    const config = { url: "https://script.google.com/macros/s/example/exec", secret: "a".repeat(64) };
    assert.equal(await loadCourseChatFormConfig(workspace, admin), null);
    await saveCourseChatFormConfig(workspace, config, admin);
    const [[path, ciphertext]] = records;
    assert.ok(!ciphertext.includes(config.secret) && !ciphertext.includes(config.url));
    assert.deepEqual(await loadCourseChatFormConfig(workspace, admin), config);
    assert.equal(await loadCourseChatFormConfig(other, admin), null);
    records.set(path.replace(workspace, other), ciphertext);
    await assert.rejects(loadCourseChatFormConfig(other, admin));
    assert.equal(courseChatFormConfigSchema.safeParse({ ...config, secret: "short" }).success, false);
  } finally {
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  }
});
