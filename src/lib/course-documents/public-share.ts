import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { COURSE_BANNER_BUCKET } from "@/lib/course-operations/banner";
import { createAdminClient } from "@/lib/supabase/admin";
import { toDocumentDetail } from "./server";

const courseRelation = "courses!inner(name,instructor_name,banner_image_path,updated_at)";
const documentColumns = "id,course_id,instructor_name,title,slug,content,status,lead_gate_enabled,lead_gate_after_block_id,created_at,updated_at,published_at";

// Check publication and the current revision for every visitor, including share-image requests.
export const getPublishedArticleInfo = cache(async (slug: string) => {
  const { data, error } = await createAdminClient().from("course_documents")
    .select(`id,updated_at,${courseRelation}`)
    .eq("slug", slug).eq("status", "published").is("deleted_at", null).maybeSingle();
  if (error) throw new Error(`공개 문서 조회 실패: ${error.code}`);
  if (!data) return null;
  const course = Array.isArray(data.courses) ? data.courses[0] : data.courses;
  if (!course) return null;
  return { id: data.id, updatedAt: data.updated_at, course };
});

class PublicationChanged extends Error {}

const readDocumentRevision = unstable_cache(async (id: string, updatedAt: string) => {
  const { data, error } = await createAdminClient().from("course_documents")
    .select(documentColumns).eq("id", id).eq("updated_at", updatedAt)
    .eq("status", "published").is("deleted_at", null).maybeSingle();
  if (error) throw new Error(`공개 문서 조회 실패: ${error.code}`);
  if (!data) throw new PublicationChanged();
  return toDocumentDetail(data);
}, ["published-course-document-revision-v1"]);

export async function getPublishedCourseDocument(slug: string) {
  const info = await getPublishedArticleInfo(slug);
  if (!info) return null;
  try {
    const document = await readDocumentRevision(info.id, info.updatedAt);
    return { course: info.course, document };
  } catch (error) {
    if (!(error instanceof PublicationChanged)) throw error;
  }

  // A concurrent edit changed the revision between lookups. Read the current publication
  // in one query so neither a false 404 nor a mismatched snapshot is cached.
  const { data, error } = await createAdminClient().from("course_documents")
    .select(`${documentColumns},${courseRelation}`)
    .eq("slug", slug).eq("status", "published").is("deleted_at", null).maybeSingle();
  if (error) throw new Error(`공개 문서 조회 실패: ${error.code}`);
  if (!data) return null;
  const course = Array.isArray(data.courses) ? data.courses[0] : data.courses;
  return course ? { course, document: toDocumentDetail(data) } : null;
}

export function unavailableShareImage() {
  return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function courseShareImage(admin: ReturnType<typeof createAdminClient>, bannerPath: string | null) {
  if (!bannerPath) return unavailableShareImage();
  const { data, error } = await admin.storage.from(COURSE_BANNER_BUCKET).download(bannerPath);
  if (error || !data) return unavailableShareImage();
  const extension = bannerPath.split(".").pop()?.toLowerCase();
  const mime = data.type || ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as Record<string, string>)[extension ?? ""];
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return unavailableShareImage();
  return new Response(await data.arrayBuffer(), {
    headers: { "Content-Type": mime, "Content-Disposition": "inline", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" },
  });
}
