import "server-only";
import { after } from "next/server";
import { start } from "workflow/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { editorImageCleanupWorkflow } from "@/workflows/editor-image-cleanup";

export async function registerEditorImageUpload(bucket: string, path: string, source: string) {
  const { error } = await createAdminClient().rpc("register_editor_image_upload", {
    p_bucket: bucket, p_path: path, p_origin: new URL(source).origin,
  });
  if (error) throw new Error("첨부 이미지 정보를 저장하지 못했습니다.");
  // Set the expiry wake-up before storing the bytes, including for canceled uploads.
  await start(editorImageCleanupWorkflow, [true]);
}

export function scheduleEditorImageCleanup() {
  after(async () => {
    const { data, error } = await createAdminClient().from("editor_image_files").select("asset_key")
      .lte("cleanup_at", new Date().toISOString()).limit(1);
    if (error || data.length) await start(editorImageCleanupWorkflow, [false]);
  });
}
