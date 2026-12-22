import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import type { Answer } from "@/lib/course-operations/chat-survey";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const size = 30;
const time = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" });

export default async function AnswersPage({ params, searchParams }: {
  params: Promise<{ courseId: string }>; searchParams: Promise<{ page?: string }>;
}) {
  const { courseId } = await params;
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) redirect("/login");
  const member = await requireCourseOperationsMembership(user.id);
  const { data: course, error } = await db.from("courses").select("id,name")
    .eq("workspace_id", member.workspace_id).eq("id", courseId).maybeSingle();
  if (error) throw new Error("강의를 확인하지 못했습니다.");
  if (!course) notFound();
  const admin = createAdminClient();
  const survey = await admin.from("course_chat_surveys").select("token").eq("course_id", course.id).maybeSingle();
  if (survey.error) throw new Error("설문을 확인하지 못했습니다.");
  if (!survey.data) notFound();
  const page = Number((await searchParams).page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) notFound();
  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  const { data, count, error: loadError } = await admin.from("course_chat_answers")
    .select("submission_id,submitted_at,answers", { count: "exact" })
    .eq("survey_token", survey.data.token).gt("submitted_at", cutoff.toISOString())
    .order("submitted_at", { ascending: false }).order("submission_id")
    .range((page - 1) * size, page * size - 1);
  if (loadError) throw new Error("응답을 불러오지 못했습니다.");
  const path = `/services/course-operations/${course.id}/chat-room-info`;
  return <main className="mx-auto max-w-5xl space-y-5 px-4 py-7">
    <Button asChild variant="outline" size="sm"><Link href={path}>← 단톡방 정보 생성</Link></Button>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">{course.name} · 사전질문 답안지</h1>
      <div className="flex items-center gap-3 text-sm">총 {(count ?? 0).toLocaleString("ko-KR")}건
        <Button variant="outline" asChild size="sm"><a href={path + "/responses"}>새로고침</a></Button>
      </div>
    </header>
    {!data.length && <p className="rounded-lg border p-6 text-center text-muted-foreground">표시할 응답이 없습니다.</p>}
    {data.map(row => {
      const answer = row.answers as Answer;
      return <article key={row.submission_id} className="space-y-3 rounded-xl border bg-card p-5">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold wrap-anywhere">{answer.name || "익명"}</h2>
          <time className="text-xs text-muted-foreground" dateTime={row.submitted_at}>{time.format(new Date(row.submitted_at))} (한국 시간)</time>
        </header>
        <p className="whitespace-pre-wrap rounded-lg bg-muted/60 p-4 leading-relaxed wrap-anywhere">{answer.question}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm wrap-anywhere [&_dt]:text-muted-foreground">
          <dt>직업</dt><dd>{answer.job}</dd>
          <dt>연령대</dt><dd>{answer.ages.join(", ")}</dd>
          <dt>부업 현황</dt><dd>{answer.sideJob}</dd>
          <dt>개인정보 동의</dt><dd>{answer.consent ? "동의" : "미동의"}</dd>
        </dl>
      </article>;
    })}
    <nav className="flex justify-center gap-4 text-sm">
      {page > 1 && <Link href={path + "/responses?page=" + (page - 1)}>← 이전</Link>}
      {page * size < (count ?? 0) && <Link href={path + "/responses?page=" + (page + 1)}>다음 →</Link>}
    </nav>
  </main>;
}
