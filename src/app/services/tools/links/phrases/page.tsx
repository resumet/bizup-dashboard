import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CoursePhraseActions } from "@/components/tools/course-phrase-editor";
import { BackLink } from "@/components/layout/back-link";
import { Button } from "@/components/ui/button";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/auth";

export const metadata = { title: "공통문구 제작" };

export default async function CoursePhrasesPage() {
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) redirect("/login");
  const { workspace_id } = await requireCourseOperationsMembership(user.id);
  const templates = await db.from("course_phrase_templates").select("id,title").eq("workspace_id", workspace_id).order("title").order("id");
  if (templates.error) throw new Error("공통문구를 불러오지 못했습니다.");
  return <main className="w-full min-w-0 space-y-6 px-4 py-6 lg:px-8">
    <header className="flex items-center gap-3">
      <Button asChild size="icon" variant="ghost"><BackLink href="/work" aria-label="업무 화면으로" /></Button>
      <h1 className="text-2xl font-semibold">공통문구 제작</h1>
      <div className="ml-auto"><CoursePhraseActions /></div>
    </header>
    {templates.data.length ? <ul aria-label="저장된 공통문구" className="divide-y overflow-hidden rounded-xl border bg-card">
      {templates.data.map(item => <li key={item.id}>
        <Link href={`/services/tools/links/phrases/${item.id}`} className="flex items-center justify-between gap-4 px-5 py-4 font-medium hover:bg-muted focus-visible:bg-muted">
          <span className="min-w-0 wrap-anywhere">{item.title}</span><ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      </li>)}
    </ul> : <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">저장된 공통문구가 없습니다. 문구 추가를 눌러 첫 문구를 등록하세요.</p>}
  </main>;
}
