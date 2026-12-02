"use client";
import { Button } from "@/components/ui/button";
import { AppearanceEditor, mediaRequest } from "./editors";
import type { Appearance } from "@/lib/youtube-management/model";
export function PublicYoutubeWorkspace({kind,token,initial}:{kind:"schedule";token:string;initial:{course:{name:string;instructor_name:string;cohort?:string|null;free_webinar_at?:string|null};appearances:Appearance[]}}){
  const endpoint=`/api/public/youtube/${kind}/${token}`;
  const webinar=initial.course.free_webinar_at ? new Date(initial.course.free_webinar_at) : null;
  const webinarLabel=webinar && Number.isFinite(webinar.getTime()) ? new Intl.DateTimeFormat("ko-KR",{dateStyle:"long",timeStyle:"short",timeZone:"Asia/Seoul"}).format(webinar) : "미정";
  return <main className="mx-auto max-w-7xl px-3 py-6 sm:px-5 sm:py-8">
    <AppearanceEditor key={JSON.stringify(initial.appearances.map(row=>[row.id,row.revision]))} initial={initial.appearances} publicMode onSave={async row=>({...row,...await mediaRequest(endpoint,row)})}
      renderHeader={(saveButton, busy) => <header className="mb-6 space-y-2">
        <div className="flex items-start justify-between gap-2 sm:items-center sm:gap-4">
          <h1 className="min-w-0 break-words text-lg font-semibold sm:text-2xl">{initial.course.instructor_name} · {initial.course.name} 출연 및 촬영 일정</h1>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
              if (window.confirm("저장하지 않은 내용은 사라집니다. 최신 내용을 불러올까요?")) window.location.reload();
            }}>새로고침</Button>
            {saveButton}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">웨비나 일정: {webinarLabel} · 기수: {initial.course.cohort || "미정"}</p>
      </header>} />
  </main>;
}
