import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { CoursePhraseActions } from "@/components/tools/course-phrase-editor";
import { CoursePhrasePreview } from "@/components/tools/course-phrase-preview";
import { Button } from "@/components/ui/button";
import { DEFAULT_SELECTABLE_COURSE_STATUS } from "@/lib/course-operations/course-status";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "공통문구 상세" };

export default async function CoursePhrasePage({ params }: { params: Promise<{ templateId: string }> }) {
  const { templateId } = await params;
  if (!z.uuid().safeParse(templateId).success) notFound();
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) redirect("/login");
  const { workspace_id } = await requireCourseOperationsMembership(user.id);
  const [template, courses] = await Promise.all([
    db.from("course_phrase_templates").select("id,title,body,revision").eq("workspace_id", workspace_id).eq("id", templateId).maybeSingle(),
    db.from("courses").select("id,cohort,instructor_name,name,pre_question_form_link,free_webinar_at,starts_at,free_kakao_room_1_link,landing_page_link,basic_payment_page_link,course_viewing_link")
      .eq("workspace_id", workspace_id).eq("status", DEFAULT_SELECTABLE_COURSE_STATUS).order("name"),
  ]);
  if (template.error || courses.error) throw new Error("공통문구와 강의를 불러오지 못했습니다.");
  if (!template.data) notFound();
  return <main className="w-full min-w-0 space-y-6 px-4 py-6 lg:px-8">
    <header className="flex flex-wrap items-center gap-3">
      <Button asChild size="icon" variant="ghost"><Link href="/services/tools/links/phrases" aria-label="공통문구 목록으로"><ArrowLeft /></Link></Button>
      <h1 className="min-w-0 flex-1 wrap-anywhere text-2xl font-semibold">{template.data.title}</h1>
      <CoursePhraseActions selected={template.data} />
    </header>
    <CoursePhrasePreview key={templateId} body={template.data.body} courses={sortByNearestWebinar(courses.data)} />
  </main>;
}
