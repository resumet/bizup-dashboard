import { sleep } from "workflow";

type ClaimedFile = { asset_key: string; bucket_id: string; object_path: string };

async function claimBatch(): Promise<ClaimedFile[]> {
  "use step";
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_editor_image_cleanup", { p_limit: 100 });
  if (error) throw new Error(`첨부 이미지 정리 대상을 조회하지 못했습니다: ${error.code}`);
  return data as ClaimedFile[];
}

async function removeBatch(files: ClaimedFile[]) {
  "use step";
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  const buckets = new Set(files.map(file => file.bucket_id));
  for (const bucket of buckets) {
    const group = files.filter(file => file.bucket_id === bucket);
    const removed = await admin.storage.from(bucket).remove(group.map(file => file.object_path));
    if (removed.error) {
      console.error("editor_image_remove_failed", bucket, removed.error.message);
      return false;
    }
    const finished = await admin.from("editor_image_files").update({ cleanup_at: null })
      .eq("deleting", true).in("asset_key", group.map(file => file.asset_key));
    if (finished.error) return false;
  }
  return true;
}

export async function editorImageCleanupWorkflow(waitForUnsavedUpload: boolean) {
  "use workflow";
  if (waitForUnsavedUpload) await sleep("7d");
  for (;;) {
    const batch = await claimBatch();
    if (!batch.length) return;
    // The checkpoint retains the exact paths across crashes, even if Storage
    // removed the bytes just before the DB acknowledgment failed.
    while (!await removeBatch(batch)) await sleep("6m");
    if (batch.length < 100) return;
  }
}
