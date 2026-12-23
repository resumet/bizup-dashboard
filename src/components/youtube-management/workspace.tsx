"use client";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import { formatWebinarCountdownLabel, formatWebinarDate } from "@/lib/course-operations/webinar-proximity";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";
import { AppearanceEditor, mediaRequest } from "./editors";
import { PublicEditingPageDialog } from "@/components/ui/public-editing-page-dialog";
import { ChannelShareDialog } from "./channel-share-dialog";
import { LiveVideoLinks } from "./live-video-links";
import type { Appearance, MediaData } from "@/lib/youtube-management/model";
import { youtubeShortPath } from "@/lib/youtube-management/short-link";
export function YoutubeWorkspace({initial,openApplication=false,embedded=false,todayKoreaDate}:{initial:MediaData;openApplication?:boolean;embedded?:boolean;todayKoreaDate:string}){
  const [settings,setSettings]=useState(initial.settings);const [busy,setBusy]=useState(false);
  const endpoint=`/api/youtube-management/${initial.course.id}`;
  const enabled=settings.public_enabled;
  const appearanceActionsDisabled = busy || settings.appearance_not_required;
  const token=settings.public_token;
  const shortCode=settings.public_short_code;
  const publicPath=youtubeShortPath("schedule",shortCode)??`/public/youtube/schedule/${token}`;
  const { course } = initial;
  const countdown = formatWebinarCountdownLabel(course.free_webinar_at ?? "", todayKoreaDate);
  async function access(nextEnabled: boolean, regenerate = false) {
    setBusy(true);
    try {
      const result = await mediaRequest(endpoint, { action: "access", kind: "schedule", enabled: nextEnabled, regenerate });
      setSettings(current => ({ ...current, ...result }));
      if (regenerate) return "주소를 재발급했습니다.";
      return nextEnabled ? "공개로 전환했습니다." : "비공개로 전환했습니다.";
    } finally { setBusy(false); }
  }
  async function updateAppearanceRequirement(appearanceNotRequired:boolean){
    setBusy(true);
    try {
      const result = await mediaRequest(endpoint, { action: "appearanceRequirement", appearanceNotRequired });
      setSettings(current => ({ ...current, ...result }));
      toast(appearanceNotRequired ? "유튜브 출연 없이 진행하도록 설정했습니다." : "유튜브 출연 진행 상태로 변경했습니다.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "유튜브 출연 진행 여부를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  return <div className={embedded ? "space-y-6" : "w-full space-y-6 px-5 py-8 lg:px-8"}>
    {!embedded && <Link href="/services/youtube-management" className="text-sm hover:underline">← 강사 출연 유튜브 관리</Link>}
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{course.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {[course.instructor_name || "강사 미정", formatDashboardCohort(course.cohort),
            countdown ? formatWebinarDate(course.free_webinar_at) : "웨비나 날짜 미정", countdown].filter(Boolean).join(" | ")}
        </p>
      </div>
      <div role="group" aria-label="강의 및 출연 관리" className="ml-auto flex max-w-full items-center gap-1 overflow-x-auto py-1 max-sm:-mx-3 max-sm:[&>*]:px-1 max-sm:[&>*]:text-xs sm:gap-2">
        <CourseHeaderActions courseId={course.id} />
        {appearanceActionsDisabled
          ? <Button size="sm" variant="outline" disabled>강사정보 받기</Button>
          : <Button asChild size="sm" variant="outline"><Link href={`/services/instructor-intakes?courseId=${course.id}`}>강사정보 받기</Link></Button>}
        <PublicEditingPageDialog title="유튜브 출연 관리 공개페이지" subject="유튜브 출연 일정" triggerLabel="공개하기" compact
          path={publicPath} enabled={enabled} busy={busy} disabled={settings.appearance_not_required} onChangeAccess={access} />
        <ChannelShareDialog courseId={course.id} />
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap text-sm sm:ml-2">
          <Checkbox checked={settings.appearance_not_required} disabled={busy} onCheckedChange={(checked)=>void updateAppearanceRequirement(checked===true)} />
          유튜브 출연 없이 진행
        </label>
        <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">{enabled?"공개 · 외부 작성 허용":"비공개 · 외부 작성 비활성화"}</span>
      </div>
    </header>
    <AppearanceEditor openApplication={openApplication} initial={initial.appearances} suggestions={initial.suggestions} landingUtms={initial.landingUtms} addDisabled={appearanceActionsDisabled}
      onBatchSave={channels => mediaRequest(endpoint, { action: "batchAppearances", channels }) as Promise<Appearance[]>}
      onSaveVideo={(row,videoUrl)=>mediaRequest(endpoint,{action:"videoUrl",id:row.id,revision:row.revision,videoUrl})}
      onSave={async(row)=>mediaRequest(endpoint,{action:"appearance",id:row.id||undefined,revision:row.revision,appearance:row}) as Promise<Appearance>} onDelete={async(row)=>{await mediaRequest(endpoint,{action:"delete",id:row.id,revision:row.revision});}} />
    <LiveVideoLinks key={course.id} courseId={course.id} initial={initial.liveVideos} />
  </div>;
}
