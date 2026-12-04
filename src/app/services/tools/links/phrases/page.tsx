import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CoursePhraseEditor } from "@/components/tools/course-phrase-editor";
import { Button } from "@/components/ui/button";
import { DEFAULT_SELECTABLE_COURSE_STATUS } from "@/lib/course-operations/course-status";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";

export const metadata = { title: "공통문구 제작" };

export default async function CoursePhrasesPage() {
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) redirect("/login");
  const { workspace_id } = await requireCourseOperationsMembership(user.id);
  const [templates, courses] = await Promise.all([
    db.from("course_phrase_templates").select("id,title,body,revision").eq("workspace_id", workspace_id).order("title").order("id"),
    db.from("courses").select("id,cohort,instructor_name,name,pre_question_form_link,free_webinar_at,starts_at,free_kakao_room_1_link,landing_page_link,basic_payment_page_link,course_viewing_link")
      .eq("workspace_id", workspace_id).eq("status", DEFAULT_SELECTABLE_COURSE_STATUS).order("name"),
  ]);
  if (templates.error || courses.error) throw new Error("공통문구와 강의를 불러오지 못했습니다.");
  return <main className="mx-auto max-w-5xl space-y-6 px-5 py-8">
    <header className="flex items-center gap-3">
      <Button asChild size="icon" variant="ghost"><Link href="/services/tools/links" aria-label="링크 모음으로"><ArrowLeft /></Link></Button>
      <h1 className="text-2xl font-semibold">공통문구 제작</h1>
    </header>
    <CoursePhraseEditor initialTemplates={templates.data} courses={sortByNearestWebinar(courses.data)} />
  </main>;
}
