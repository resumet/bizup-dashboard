import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePdfDocument } from "@/lib/course-documents/pdf-server";
import { PDF_BUCKET } from "@/lib/course-documents/pdf";
import { unlockCookieName, verifyUnlockToken } from "@/lib/course-documents/server";

type Context = { params: Promise<{ jobId: string; asset: string; slug?: string }> };

function assetFailure(status: 404 | 500, reason: string) {
  const event = { event: "course_document_pdf_asset", status, reason };
  if (status === 500) console.error(event);
  else console.info(event);
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}

function isMissingObject(error: { status?: number; statusCode?: string; message: string; code?: string }) {
  if (error.code === "NoSuchBucket" || /^bucket not found$/iu.test(error.message)) return false;
  return error.code === "NoSuchKey" || error.code === "NoSuchObject" || error.status === 404
    || error.statusCode === "404" || /^object not found$/iu.test(error.message);
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const { jobId, asset, slug } = await params;
    if (!z.uuid().safeParse(jobId).success || !/^p\d+-\d+\.png$/u.test(asset)) {
      return assetFailure(404, "invalid_asset_path");
    }
    const admin = createAdminClient();
    const { data: job, error: jobError } = await admin.from("course_document_pdf_imports")
      .select("document_id,source_path").eq("id", jobId).maybeSingle();
    if (jobError) return assetFailure(500, "import_lookup_failed");
    if (!job) return assetFailure(404, "import_missing");

    const { data: published, error: indexError } = await admin.from("course_document_pdf_assets")
      .select("is_public").eq("document_id", job.document_id).eq("job_id", jobId).eq("asset", asset).maybeSingle();
    if (indexError) return assetFailure(500, "asset_index_lookup_failed");
    if (!published?.is_public) {
      const jar = await cookies();
      const unlocked = published && verifyUnlockToken(jar.get(unlockCookieName(job.document_id))?.value, job.document_id);
      if (!unlocked) {
        const reason = published ? "lead_gate_locked" : "asset_not_published";
        if (slug !== undefined) return assetFailure(404, reason);
        try {
          await requirePdfDocument(job.document_id, jar.get(`pdf_course_${job.document_id}`)?.value);
        } catch (error) {
          if (error instanceof Error && ["NOT_FOUND", "UNAUTHORIZED", "FORBIDDEN", "EXTERNAL_DISABLED"].includes(error.message)) {
            return assetFailure(404, reason);
          }
          return assetFailure(500, "editor_access_lookup_failed");
        }
      }
    }

    const path = `${job.source_path.slice(0, job.source_path.lastIndexOf("/"))}/${asset}`;
    const { data, error } = await admin.storage.from(PDF_BUCKET).download(path);
    if (error && !isMissingObject(error)) return assetFailure(500, "storage_read_failed");
    if (error || !data) return assetFailure(404, "file_missing");
    return new Response(data, { headers: {
      "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return assetFailure(500, "unexpected_error");
  }
}
