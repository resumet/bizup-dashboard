import { ChevronRight } from "lucide-react";
import { redirect } from "next/navigation";
import { isVariant, landingPath, variantLabel, type PublicLandingSummary } from "@/lib/course-ad-landings/model";
import { publicLandingOrigin } from "@/lib/course-ad-landings/server";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function LandingDirectoryPage() {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  const admin = createAdminClient();
  const summaries: PublicLandingSummary[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.from("course_ad_landings")
      .select("course_id,variant,courses!inner(name,free_webinar_at)")
      .eq("courses.workspace_id", membership.workspace_id)
      .eq("published", true).order("course_id").order("variant")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("공개 랜딩 목록을 불러오지 못했습니다.");
    for (const row of data) {
      const course = Array.isArray(row.courses) ? row.courses[0] : row.courses;
      if (course && isVariant(row.variant)) {
        summaries.push({ courseId: row.course_id, variant: row.variant, name: course.name, freeWebinarAt: course.free_webinar_at });
      }
    }
    if (data.length < pageSize) break;
  }
  const landings = sortByNearestWebinar(summaries);
  const origin = publicLandingOrigin();
  return <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="mb-6 text-2xl font-bold">전체 랜딩페이지 ({landings.length.toLocaleString("ko-KR")}개)</h1>
      {landings.length ? <ul className="divide-y border-y">
        {landings.map(landing => <li key={landing.courseId + landing.variant}>
          <a className="flex items-center justify-between gap-4 rounded-sm px-2 py-4 hover:bg-muted focus-visible:outline-2"
            href={origin + landingPath(landing.courseId, landing.variant)}>
            <span className="grid gap-1">
              <span className="font-semibold">{landing.name}</span>
              <span className="text-sm text-muted-foreground">{variantLabel[landing.variant]}</span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </a>
        </li>)}
      </ul> : <p className="py-6 text-muted-foreground">현재 공개된 랜딩페이지가 없습니다.</p>}
  </main>;
}
