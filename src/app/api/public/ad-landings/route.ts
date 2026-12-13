import { isVariant, type PublicLandingSummary } from "@/lib/course-ad-landings/model";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const admin = createAdminClient();
  const landings: PublicLandingSummary[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.from("course_ad_landings")
      .select("course_id,variant,courses!inner(name,free_webinar_at)")
      .eq("published", true).order("course_id").order("variant")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("공개 랜딩 목록을 불러오지 못했습니다.");
    for (const row of data) {
      const course = Array.isArray(row.courses) ? row.courses[0] : row.courses;
      if (course && isVariant(row.variant)) {
        landings.push({ courseId: row.course_id, variant: row.variant, name: course.name, freeWebinarAt: course.free_webinar_at });
      }
    }
    if (data.length < pageSize) break;
  }
  return Response.json(sortByNearestWebinar(landings), { headers: { "Cache-Control": "no-store" } });
}
