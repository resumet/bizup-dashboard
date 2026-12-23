import Link from "next/link";
export { answersMetadata as generateMetadata } from "@/lib/course-operations/survey-preview-server";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SurveyDownload } from "@/components/course-operations/survey-download";
import { surveyAnswerAccess } from "@/lib/course-operations/chat-answers-server";
import { answerCells, answerHeaders } from "@/lib/course-operations/chat-answers";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const size = 30;
const time = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" });

export default async function AnswersPage({ params, searchParams }: {
  params: Promise<{ courseId: string }>; searchParams: Promise<{ page?: string; view?: string }>;
}) {
  const { courseId } = await params;
  const access = await surveyAnswerAccess(courseId);
  if (access.status === 401) redirect("/login");
  if (access.status === 404) notFound();
  const { course, load } = access;
  const query = await searchParams;
  const page = Number(query.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) notFound();
  const table = query.view === "table";
  const { data, count } = await load((page - 1) * size, size);
  const path = `/services/course-operations/${course.id}/chat-room-info`;
  const href = (n: number, showTable = table) => `${path}/responses?page=${n}${showTable ? "&view=table" : ""}`;
  return <main className={`mx-auto space-y-5 px-4 py-7 ${table ? "max-w-[1600px]" : "max-w-5xl"}`}>
    <Button asChild variant="outline" size="sm"><Link href={path}>← 단톡방 정보 생성</Link></Button>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">{course.name} · 사전질문 답안지</h1>
      <div className="flex flex-wrap items-center gap-3 text-sm">총 {(count ?? 0).toLocaleString("ko-KR")}건
        <Button variant="outline" asChild size="sm"><a href={href(page)}>새로고침</a></Button>
        <SurveyDownload courseId={course.id} empty={!count} />
      </div>
    </header>
    <nav aria-label="답안지 보기 방식" className="inline-flex rounded-lg bg-muted p-1">
      {[false, true].map(mode => <Link key={String(mode)} href={href(page, mode)} aria-current={table === mode ? "page" : undefined}
        className="rounded-md px-5 py-1.5 text-sm font-medium text-muted-foreground aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm">
        {mode ? "표" : "일반"}
      </Link>)}
    </nav>
    {!data.length && <p className="rounded-lg border p-6 text-center text-muted-foreground">표시할 응답이 없습니다.</p>}
    {table ? data.length > 0 && <div className="overflow-hidden rounded-xl border">
      <Table className="min-w-[1050px] table-fixed" aria-label="사전질문 답안지">
        <colgroup>{[15, 9, 11, 8, 14, 33, 10].map((width, i) => <col key={answerHeaders[i]} style={{ width: width + "%" }} />)}</colgroup>
        <TableHeader className="bg-muted"><TableRow>{answerHeaders.map(label =>
          <TableHead key={label} scope="col" className="whitespace-normal">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{data.map(row => <TableRow key={row.submission_id}>
          {answerCells(row).map((value, i) => <TableCell key={answerHeaders[i]} className="align-top whitespace-pre-wrap wrap-anywhere py-3">{value}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </div> : data.map(row => {
      const answer = row.answers;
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
      {page > 1 && <Link href={href(page - 1)}>← 이전</Link>}
      {page * size < (count ?? 0) && <Link href={href(page + 1)}>다음 →</Link>}
    </nav>
  </main>;
}
