import { COURSE_BANNER_BUCKET, MAX_COURSE_BANNER_SIZE } from "@/lib/course-operations/banner";
import { optimizeCourseBanner } from "@/lib/course-operations/banner-server";
import { fetchPreviewMetadata } from "@/lib/guide-pages/link-metadata";
import { previewUrl } from "@/lib/guide-pages/link-preview";
import { getPublicResponse } from "@/lib/guide-pages/public-response";
import {
  courseOperationsApiError,
  requireCourseOperationsMembership,
  requireCourseOperationsUser,
} from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const supabase = await createClient();
    const user = await requireCourseOperationsUser(supabase);
    const membership = await requireCourseOperationsMembership(user.id);
    const { courseId } = await params;
    const { data: course } = await supabase.from("courses").select("id")
      .eq("workspace_id", membership.workspace_id).eq("id", courseId).maybeSingle();
    if (!course) throw new Error("NOT_FOUND");

    const landing = previewUrl((await request.json())?.url);
    if (!landing) throw new Error("강의 랜딩페이지 주소를 확인해 주세요.");
    const metadata = await fetchPreviewMetadata(landing, AbortSignal.timeout(8000), true).catch(() => null);
    if (!metadata) throw new Error("랜딩페이지를 열 수 없습니다. 주소를 확인해 주세요.");
    const image = previewUrl(metadata.imageUrl);
    if (!image) throw new Error("랜딩페이지에서 og:image 대표이미지를 찾지 못했습니다.");
    const remote = await getPublicResponse(image, "image/png,image/jpeg,image/webp", AbortSignal.timeout(10000))
      .catch(() => null);
    if (!remote) throw new Error("랜딩페이지의 대표이미지를 불러오지 못했습니다.");
    const { res } = remote;
    try {
      const type = res.headers["content-type"]?.split(";")[0].trim().toLowerCase();
      if (res.statusCode !== 200 || !type || !["image/png", "image/jpeg", "image/webp"].includes(type)) {
        throw new Error("대표이미지를 JPG, PNG 또는 WebP로 불러올 수 없습니다.");
      }
      const parts: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      for await (const chunk of res) {
        size += chunk.length;
        if (size > MAX_COURSE_BANNER_SIZE) throw new Error("대표이미지는 8MB까지 지원합니다.");
        parts.push(new Uint8Array(chunk));
      }
      const banner = await optimizeCourseBanner(new File(parts, "랜딩페이지 대표이미지", { type }));
      return new Response(new Uint8Array(banner), { headers: {
        "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      } });
    } finally {
      res.destroy();
    }
  } catch (error) {
    return courseOperationsApiError(error);
  }
}

// Banner URLs carry ?v=<courses.updated_at>, and every banner change updates
// that timestamp, so a versioned response never changes and can be cached
// for good. Unversioned URLs keep a short cache.
const VERSIONED_CACHE = "private, max-age=31536000, immutable";
const UNVERSIONED_CACHE = "private, max-age=300";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const supabase = await createClient();
  try {
    const [user, { courseId }] = await Promise.all([
      requireCourseOperationsUser(supabase),
      params,
    ]);
    const admin = createAdminClient();
    // Look up the course alongside the membership check; the workspace match
    // below keeps the response limited to the caller's workspace.
    const [membership, { data: course, error }] = await Promise.all([
      requireCourseOperationsMembership(user.id),
      admin
        .from("courses")
        .select("banner_image_path,workspace_id")
        .eq("id", courseId)
        .maybeSingle(),
    ]);
    if (error) throw new Error(`강의 조회 실패: ${error.code}`);
    if (!course?.banner_image_path || course.workspace_id !== membership.workspace_id) {
      throw new Error("NOT_FOUND");
    }

    const { data, error: downloadError } = await admin.storage
      .from(COURSE_BANNER_BUCKET)
      .download(course.banner_image_path);
    if (downloadError || !data) throw new Error("배너 이미지를 찾을 수 없습니다.");

    return new Response(await data.arrayBuffer(), {
      headers: {
        "Cache-Control": new URL(request.url).searchParams.get("v")
          ? VERSIONED_CACHE
          : UNVERSIONED_CACHE,
        "Content-Type": data.type || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return courseOperationsApiError(error);
  }
}
