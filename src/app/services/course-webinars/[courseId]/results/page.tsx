import { notFound, redirect } from "next/navigation";
import { CourseWebinarEditor } from "@/components/course-operations/course-webinar-editor";
import { CourseWebinarHeader } from "@/components/course-operations/course-webinar-header";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function CourseWebinarResultsPage({ params }: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  const { data: course, error } = await supabase.from("courses")
    .select("id,name,instructor_name,cohort,free_webinar_at")
    .eq("id", courseId)
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();
  if (error) throw new Error(`강의 조회 실패: ${error.code}`);
  if (!course) notFound();

  return (
    <main className="min-h-screen">
      <CourseWebinarHeader course={course} title="웨비나 실적" />
      <div className="mx-auto max-w-[1900px] px-5 py-8 lg:px-8">
        <CourseWebinarEditor courseId={course.id} />
      </div>
    </main>
  );
}
