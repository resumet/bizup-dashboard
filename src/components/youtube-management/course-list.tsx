"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";

import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, ExternalLink } from "lucide-react";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { formatWebinarDate } from "@/lib/course-operations/webinar-proximity";
import { appearanceFeeWithVat } from "@/lib/youtube-management/appearance-fees";
import { confirmedFeeSummary, formatAppearanceFee, groupYoutubeCourses, YOUTUBE_COURSE_GROUPS, type AppearanceChannel } from "@/lib/youtube-management/course-list";
import type { CourseMedia } from "@/lib/youtube-management/model";

type YoutubeCourse = CourseMedia & {
  appearanceNotRequired: boolean;
  appearanceChannels: AppearanceChannel[];
};

export function YoutubeCourseList({ courses, embedded = false }: { courses: YoutubeCourse[]; embedded?: boolean }) {
  const [search, setSearch] = useState("");
  const visible = courses.filter((course) =>
    `${course.name} ${course.instructor_name} ${course.cohort}`.toLowerCase().includes(search.toLowerCase()),
  );
  const grouped = groupYoutubeCourses(visible);

  return <div className={embedded ? "space-y-6" : "w-full space-y-6 px-5 py-8 lg:px-8"}>
    {!embedded ? <Link href="/work" className="text-sm hover:underline">← 운영 워크스페이스</Link> : null}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">강사 출연 유튜브 관리</h1>
    </div>
    <Input aria-label="강의 검색" placeholder="강의명, 강사명, 기수 검색" value={search} onChange={(event) => setSearch(event.target.value)} />
    <div className="space-y-4">{YOUTUBE_COURSE_GROUPS.map((group) => {
      const items = grouped[group.key];
      return <details key={group.key} open={group.defaultOpen} className="group rounded-lg border">
        <summary className="cursor-pointer px-4 py-3 font-medium">{group.label}<span className="ml-2 text-sm text-muted-foreground">{items.length.toLocaleString("ko-KR")}</span></summary>
        {items.length ? <div className="border-t">
          <div aria-hidden="true" className={rowLayout + " hidden bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground lg:grid"}>
            <span>강의 · 웨비나</span><span>출연 채널</span><span className="text-right">확정 출연료 · 부가세 포함</span>
          </div>
          <ul className="divide-y">{items.map(course => <CourseAppearanceRow key={course.id} course={course} />)}</ul>
        </div> : <p className="p-5 text-sm text-muted-foreground">해당 상태의 강의가 없습니다.</p>}
      </details>;
    })}</div>
  </div>;
}

const rowLayout = "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(9rem,.55fr)] lg:gap-x-6";

function CourseAppearanceRow({ course }: { course: YoutubeCourse }) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  async function changeStatus(channel: AppearanceChannel, status: "confirmed" | "requested" | "declined") {
    if(saving || !channel.id || channel.revision === undefined) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/youtube-management/${course.id}`, {method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"status",id:channel.id,revision:channel.revision,status})});
      const data = await response.json();
      if(!response.ok) throw new Error(data.message || "출연 상태를 저장하지 못했습니다.");
      toast("출연 상태를 저장했습니다.");
      router.refresh();
    } catch(error) { toast(error instanceof Error ? error.message : "저장하지 못했습니다.", {tone:"error"}); }
    finally { setSaving(false); }
  }
  const channels = new Map<string, AppearanceChannel>();
  for (const channel of course.appearanceChannels) {
    if (!channel.name.trim()) continue;
    const current = channels.get(channel.channelKey);
    if (!current || (!current.confirmed && (channel.confirmed || (current.declined && !channel.declined)))) {
      channels.set(channel.channelKey, channel);
    }
  }
  const ordered = [...channels.values()].sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || Number(a.declined) - Number(b.declined));
  const confirmed = ordered.filter(channel => channel.confirmed);
  const fees = confirmedFeeSummary(course.appearanceChannels);
  const panelId = "appearance-channels-" + course.id;
  return <li className="bg-card first:rounded-t-none last:rounded-b-lg">
    <div className={rowLayout + " grid gap-y-3 px-4 py-4 sm:grid-cols-2 lg:items-center"}>
      <div className="min-w-0">
        <Link href={`/services/youtube-management/${course.id}`} className="break-words text-base font-semibold leading-snug hover:underline">{course.name}</Link>
        <p className="mt-1 text-sm text-muted-foreground">{course.instructor_name || "강사 미정"} · {formatDashboardCohort(course.cohort)} · 웨비나 <time dateTime={course.free_webinar_at || undefined}>{formatWebinarDate(course.free_webinar_at)}</time></p>
      </div>
      <div className="min-w-0 text-sm">
        {!course.appearanceNotRequired && <Link className="mr-2 inline-flex rounded-md border px-2.5 py-1.5 font-medium hover:bg-muted" href={`/services/youtube-management/${course.id}?tab=apply`}>출연 신청</Link>}
        {course.appearanceNotRequired ? "출연 진행하지 않음" : ordered.length ? <>
          <button aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(!expanded)} className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm font-medium hover:bg-muted">
            <span>신청 현황 {ordered.length.toLocaleString("ko-KR")}개 · </span><span className={confirmed.length ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>확정 {confirmed.length.toLocaleString("ko-KR")}개</span>
            <ChevronDown aria-hidden="true" className={expanded ? "size-4 rotate-180" : "size-4"} />
          </button>
          {confirmed.length > 0 && <p className="mt-1.5 break-words text-xs text-muted-foreground">{confirmed.map(channel => channel.name).join(" · ")}</p>}
        </> : <span className="text-muted-foreground">등록 채널 없음</span>}
      </div>
      <div className="lg:text-right">
        <p className="text-xs text-muted-foreground lg:hidden">확정 출연료 · 부가세 포함</p>
        <strong className="text-base tabular-nums">{course.appearanceNotRequired ? "—" : formatAppearanceFee(fees.total)}</strong>
        {!course.appearanceNotRequired && fees.missing > 0 && <p className="text-xs text-muted-foreground">단가 미등록 {fees.missing.toLocaleString("ko-KR")}개</p>}
      </div>

    </div>
    <div id={panelId} hidden={!expanded} className="mx-4 mb-4 max-w-5xl overflow-hidden rounded-lg border">
      {expanded && <Table>
        <TableHeader><TableRow className="bg-muted/50"><TableHead>채널</TableHead><TableHead>출연 상태</TableHead><TableHead>메모</TableHead><TableHead className="text-right">공급가액</TableHead><TableHead className="text-right">확정액 (부가세 포함)</TableHead></TableRow></TableHeader>
        {[false, true].map(declined => {
          const members = ordered.filter(channel => channel.declined === declined);
          if (!members.length) return null;
          return <TableBody key={String(declined)}>
          {declined && <TableRow><th scope="rowgroup" colSpan={5} className="bg-muted/50 px-2 py-2 text-left">출연 불가 채널</th></TableRow>}
          {members.map(channel => <TableRow key={channel.channelKey}>
          <TableCell className="whitespace-normal font-medium">{channel.href ? <a className="inline-flex items-center gap-1 hover:underline" href={channel.href} target="_blank" rel="noopener noreferrer">{channel.name}<ExternalLink className="size-3 shrink-0" /><span className="sr-only">새 탭에서 열기</span></a> : channel.name}</TableCell>
          <TableCell>{!channel.confirmed && !channel.declined && !channel.requested && <span className="text-xs text-muted-foreground">요청전</span>}<div role="group" aria-label={`${channel.name} 출연 상태`} className="flex gap-1">
            {(["confirmed","requested","declined"] as const).map(status => {
              const selected = status === "confirmed" ? channel.confirmed : status === "declined" ? channel.declined : channel.requested === true;
              const label = {confirmed:"확정",requested:"요청완료",declined:"불가"}[status];
              const color = {confirmed:"bg-emerald-100 text-emerald-800 border-emerald-500",requested:"bg-amber-100 text-amber-800 border-amber-500",declined:"bg-red-100 text-red-800 border-red-500"}[status];
              return <button key={status} type="button" aria-pressed={selected} disabled={saving || !channel.id || selected}
                onClick={()=>void changeStatus(channel,status)} className={`rounded-full border px-2.5 py-1 text-xs font-medium disabled:cursor-default ${selected ? color : "bg-background text-muted-foreground hover:bg-muted"}`}>{label}</button>;
            })}
          </div></TableCell>
          <TableCell className="min-w-32 max-w-96 whitespace-pre-wrap break-words">{channel.note || "—"}</TableCell>
          <TableCell className="text-right tabular-nums">{formatAppearanceFee(channel.appearanceFee)}</TableCell>
          <TableCell className="text-right tabular-nums">{channel.confirmed ? formatAppearanceFee(channel.appearanceFee === null ? null : appearanceFeeWithVat(channel.appearanceFee)) : "—"}</TableCell>
        </TableRow>)}</TableBody>;
        })}
      </Table>}
    </div>
  </li>;
}
