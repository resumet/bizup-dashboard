import Link from "next/link";
import { notFound } from "next/navigation";
import { instructorContact, instructorCourses, instructorPerformance, instructorPageContext } from "@/lib/instructors/server";
import { summarizeChannels, type ChannelResult } from "@/lib/instructors/performance";
import { InstructorContactForm } from "@/components/instructors/contact-form";
import { ChannelPlan } from "@/components/instructors/channel-plan";
import { formatWebinarDate } from "@/lib/course-operations/webinar-proximity";
import { Table,TableHeader,TableRow,TableHead,TableBody,TableCell } from "@/components/ui/table";

const format = (n:number|null,unit="",digits=0)=>n===null?"—":n.toLocaleString("ko-KR",{maximumFractionDigits:digits})+unit;
const ratio = (a:number|null,b:number|null)=>a===null || !b ? null : a/b;
type Summary = ReturnType<typeof summarizeChannels>[number];

function PerformanceTable({rows}:{rows:(ChannelResult | Summary)[]}) {
  return <div className="rounded-lg border"><Table>
    <TableHeader><TableRow>{["매체/채널","투입비","유입 DB","결제 건수","결제금액","DB당 비용","결제당 비용","결제/DB","매출배수"].map(t=><TableHead key={t}>{t}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map(r=>{
      const partial="partial" in r && r.partial;
      const conversion=ratio(r.orders,r.leads);
      return <TableRow key={r.key}><TableCell className="whitespace-normal"><span className="mr-2 text-xs text-muted-foreground">{r.medium}</span>{r.name}
        {partial && <span className="ml-2 text-xs text-muted-foreground">일부 집계</span>}</TableCell>
        <TableCell>{format(r.spend,"원")}</TableCell><TableCell>{format(r.leads,"건")}</TableCell><TableCell>{format(r.orders,"건")}</TableCell>
        <TableCell>{format(r.revenue,"원")}</TableCell><TableCell>{format(partial?null:ratio(r.spend,r.leads),"원")}</TableCell>
        <TableCell>{format(partial?null:ratio(r.spend,r.orders),"원")}</TableCell><TableCell>{format(partial||conversion===null?null:conversion*100,"%",1)}</TableCell>
        <TableCell className="font-medium">{format("multiple" in r?r.multiple:r.canCompare?ratio(r.revenue,r.spend):null,"배",2)}</TableCell>
      </TableRow>;})}
      {!rows.length && <TableRow><TableCell colSpan={9} className="py-6 text-center">집계할 채널 자료가 없습니다.</TableCell></TableRow>}
    </TableBody></Table></div>;
}

function Recommendation({title,items,empty}:{title:string;items:Summary[];empty:string}) {
  return <div className="rounded-lg border p-4"><h3 className="mb-2 font-semibold">{title}</h3>
    {items.length ? <ul className="divide-y">{items.map(r=><li className="flex items-baseline justify-between gap-3 py-1.5" key={r.key}><span>{r.name}</span>
      <span className="shrink-0 text-sm tabular-nums">{format(r.multiple,"배",2)} · 강의 {format(r.comparableCourses,"개")}</span></li>)}</ul>
    : <p className="text-sm text-muted-foreground">{empty}</p>}</div>;
}

export default async function InstructorPage({params}:{params:Promise<{courseId:string}>}) {
  const {courseId}=await params;
  const ctx=await instructorPageContext();
  const group=await instructorCourses(ctx,courseId);
  if (!group) notFound();
  const [profile,history]=await Promise.all([instructorContact(ctx,group.key,group.courses),instructorPerformance(ctx,group.courses)]);
  const summary=summarizeChannels(history);
  const ranked=summary.filter(r=>r.multiple!==null);
  const youtube=ranked.filter(r=>r.medium==="유튜브");
  const high=ranked[0]?.multiple, low=ranked.at(-1)?.multiple;
  const unknown=history.reduce((s,c)=>s+c.unknownOrders,0), unmatched=history.reduce((s,c)=>s+c.unmatchedFees,0);
  return <main className="mx-auto max-w-[1500px] space-y-6 px-5 py-8 lg:px-8">
    <Link className="text-sm underline underline-offset-4" href="/services/instructors">강사 관리</Link>
    <h1 className="text-2xl font-semibold">{profile.contact.name}</h1>
    <InstructorContactForm key={profile.revision} courseId={courseId} {...profile}/>
    <section className="space-y-3"><h2 className="text-lg font-semibold">다음 강의 채널 선택</h2>
      <div className="grid gap-3 lg:grid-cols-2"><Recommendation title="재출연 우선 검토" items={youtube.filter(r=>r.multiple!>=1)} empty="투입비 이상 매출이 확인된 출연 채널이 없습니다."/>
        <Recommendation title="재출연 보류" items={youtube.filter(r=>r.multiple!<1).reverse()} empty="투입비 미만 매출이 확인된 출연 채널이 없습니다."/></div>
      <p className="text-sm text-muted-foreground">웨비나가 지난 강의 또는 완료 강의에서 확인된 결제금액을 채널 투입비로 나눕니다. 1배는 채널 비용을 회수한 수준이며, 강사 배분·PG 수수료 등은 이 기준에 포함하지 않습니다.</p>
    </section>
    <section className="space-y-3"><h2 className="text-lg font-semibold">광고·출연 채널별 성과</h2>
      {ranked.length>0 && <p className="text-sm">최고 {ranked.filter(r=>r.multiple===high).map(r=>r.name).join(", ")} {format(high??null,"배",2)}
        {low!==high && <> · 최저 {ranked.filter(r=>r.multiple===low).map(r=>r.name).join(", ")} {format(low??null,"배",2)}</>}</p>}
      <PerformanceTable rows={summary}/>
      <p className="text-xs leading-relaxed text-muted-foreground">유입 DB는 강의별 무료수강생 명단을 기준으로 집계합니다. 명단이 없으면 내부광고 장부에 기록된 채널별 DB를 사용합니다. 0건은 확인된 유입이 0건인 경우이며, —는 자료 부족 또는 계산 불가입니다. 결제는 환불을 차감한 유효 주문 기준입니다. RS 정산·주문 유입 정보 순으로 연결하고, 정보가 없으면 같은 강의에서 연락처가 한 유입경로에만 연결된 신청을 사용합니다. 유튜브 투입비는 출연료와 RS 지급액, 구글·메타는 매체 광고비입니다.</p>
      {(unknown>0 || unmatched>0) && <p className="text-sm text-muted-foreground">유입 미확인 결제 {format(unknown,"건")} · 채널 미배정 유튜브 비용 {format(unmatched,"원")}</p>}
    </section>
    <ChannelPlan options={ranked.map(r=>({key:r.key,name:r.name,medium:r.medium,multiple:r.multiple!,spend:r.comparableSpend,courses:r.comparableCourses}))}/>
    <section className="space-y-3"><h2 className="text-lg font-semibold">진행한 강의</h2>
      {history.map(course=><article key={course.id} className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Link className="font-semibold underline underline-offset-4" href={`/services/course-operations/${course.id}`}>{course.name} {course.cohort}</Link>
          <span className="text-sm text-muted-foreground">{course.status} · 웨비나 {formatWebinarDate(course.webinar)}</span></div>
        <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href={`/services/youtube-management/${course.id}`}>유튜브 출연 내역</Link>
          <Link className="underline" href={`/services/course-operations/${course.id}/settlements`}>정산 내역</Link></div>
        <p className="text-sm">출연 채널 · {course.rows.filter(r=>r.appearance).map(r=>r.name).join(", ") || "확인된 출연 내역 없음"}</p>
        <details><summary className="cursor-pointer text-sm">강의별 성과 보기</summary><div className="mt-3"><PerformanceTable rows={course.rows}/></div>
          {!course.hasRoster && <p className="mt-2 text-xs text-muted-foreground">무료수강생 명단을 가져오면 이 강의의 신청 내역으로 유입 DB를 집계합니다. <Link className="underline" href={`/services/course-operations/${course.id}/free-students`}>무료수강생 명단 열기</Link></p>}
        </details>
      </article>)}
    </section>
  </main>;
}
