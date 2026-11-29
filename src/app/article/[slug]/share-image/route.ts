import { courseShareImage, getPublishedArticleInfo, unavailableShareImage } from "@/lib/course-documents/public-share";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const result = await getPublishedArticleInfo(slug);
    if (!result) return unavailableShareImage();
    return await courseShareImage(createAdminClient(), result.course.banner_image_path);
  } catch { return unavailableShareImage(); }
}
