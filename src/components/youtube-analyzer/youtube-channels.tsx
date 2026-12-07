"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, LoaderCircle, Mail, Pause, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { ChannelDetailsEditor } from "@/components/youtube-analyzer/channel-details-editor";
import { EmailDraftSettings } from "@/components/youtube-analyzer/email-draft-settings";
import { YoutubeVideoTrendChart } from "@/components/youtube-analyzer/youtube-video-trend-chart";
import { buildGmailComposeWithAccountChooser } from "@/lib/youtube-analyzer/gmail";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CHANNEL_CATEGORIES, DEFAULT_YOUTUBE_EMAIL_SETTINGS, inputs, parseSource, errorMessages, type Analysis, type AnalysisRequest, type Batch, type ChannelCategory, type Video, type YoutubeEmailCourse, type YoutubeEmailSettings } from "@/lib/youtube-analyzer/model";
import { sortChannels, type ChannelSort, type SortDirection } from "@/lib/youtube-analyzer/sort";

type CategoryFilter = "all" | "uncategorized" | ChannelCategory;
type CustomMetric = "views" | "comments" | "likes";
type CustomPeriod = 3 | 7 | 15 | 30;

const number = (n: number | null | undefined) => n == null ? "-" : Math.round(n).toLocaleString("ko-KR");
const date = (s: string) => new Date(s).toLocaleString("ko-KR");
const courseDateFormatter = new Intl.DateTimeFormat("ko-KR", {timeZone:"Asia/Seoul",year:"numeric",month:"long",day:"numeric"});
const courseDate = (s: string) => courseDateFormatter.format(new Date(s));
const statuses: Record<string,string> = {
  pending:"대기", running:"분석 중", resolving:"채널 확인 중", fetching_channel:"채널 확인 완료",
  fetching_videos:"영상 수집 중", calculating:"통계 계산 중", saving:"저장 중", completed:"완료",
  partial:"일부 완료", failed:"실패",
};
const active = (batch: Batch | null) => !!batch && ["pending","running","pausing"].includes(batch.status);

function customAverage(run: Analysis, metric: CustomMetric, period: CustomPeriod) {
  const since = Date.now() - period * 24 * 60 * 60 * 1000;
  const values = (run.recent_videos ?? []).filter(video=>Date.parse(video.publishedAt) >= since).map(video=>metric === "views" ? video.views : metric === "comments" ? video.comments : video.likes).filter((value): value is number=>typeof value === "number");
  return values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
}

function sortCustomChannels(runs: Analysis[], metric: CustomMetric, period: CustomPeriod, direction: SortDirection) {
  return [...runs].sort((left, right) => {
    const leftValue = customAverage(left, metric, period);
    const rightValue = customAverage(right, metric, period);
    if (leftValue === null && rightValue !== null) return 1;
    if (rightValue === null && leftValue !== null) return -1;
    if (leftValue !== null && rightValue !== null && leftValue !== rightValue) return direction === "desc" ? rightValue - leftValue : leftValue - rightValue;
    return left.position - right.position || left.channel_id.localeCompare(right.channel_id);
  });
}

function upwardTrend(run: Analysis) {
  const recentVideos = [...(run.recent_videos ?? [])]
    .sort((left, right) => left.publishedAt.localeCompare(right.publishedAt) || left.id.localeCompare(right.id))
    .slice(-40);
  if (recentVideos.slice(-5).some((video) => video.views <= 10_000)) return null;
  const videos = [...recentVideos]
    .sort((left, right) => left.views - right.views || left.publishedAt.localeCompare(right.publishedAt) || left.id.localeCompare(right.id))
    .slice(2, -2)
    .sort((left, right) => left.publishedAt.localeCompare(right.publishedAt) || left.id.localeCompare(right.id));
  if (videos.length < 8) return null;
  const average = videos.reduce((sum, video) => sum + video.views, 0) / videos.length;
  const meanIndex = (videos.length - 1) / 2;
  const denominator = videos.reduce((sum, _, index) => sum + (index - meanIndex) ** 2, 0);
  const slope = videos.reduce((sum, video, index) => sum + (index - meanIndex) * (video.views - average), 0) / denominator;
  if (!Number.isFinite(slope) || slope <= 0 || average <= 0) return null;
  return { sampleCount: videos.length, percentPerVideo: slope / average * 100 };
}

async function api(path = "", init?: RequestInit) {
  const response = await fetch(`/api/youtube-channels${path}`, {cache:"no-store",...init});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "요청에 실패했습니다.");
  return data;
}

function displayUrl(url: string) {
  try { return decodeURI(url); } catch { return url; }
}

export function YoutubeChannels({ maxUrls = 50 }: { maxUrls?: number }) {
  const [text,setText] = useState("");
  const [addOpen,setAddOpen] = useState(false);
  const [addError,setAddError] = useState("");
  const [batchId,setBatchId] = useState<string | null>(null);
  const [reanalyzeBatch,setReanalyzeBatch] = useState(false);
  const [batch,setBatch] = useState<Batch | null>(null);
  const [requests,setRequests] = useState<AnalysisRequest[]>([]);
  const [runs,setRuns] = useState<Analysis[]>([]);
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);
  const [submitting,setSubmitting] = useState(false);
  const [revision,setRevision] = useState(0);
  const [hasMore,setHasMore] = useState(false);
  const [loadingMore,setLoadingMore] = useState(false);
  const [refreshingEngagement,setRefreshingEngagement] = useState(false);
  const [engagementMessage,setEngagementMessage] = useState("");
  const [engagementError,setEngagementError] = useState("");
  const [reanalyzingAll,setReanalyzingAll] = useState(false);
  const [stoppingAll,setStoppingAll] = useState(false);
  const [stopAllMessage,setStopAllMessage] = useState("");
  const [reanalyzingChannelId,setReanalyzingChannelId] = useState<string | null>(null);
  const [reanalysisOpen,setReanalysisOpen] = useState(false);
  const [reanalysisSummary,setReanalysisSummary] = useState<{eligibleCount:number;resumable:{id:string;input_count:number;status:string;created_at:string;paused_at:string|null}|null}>({eligibleCount:0,resumable:null});
  const [reanalysisError,setReanalysisError] = useState("");
  const [categoryFilter,setCategoryFilter] = useState<CategoryFilter>("all");
  const [sortBy,setSortBy] = useState<ChannelSort>("position");
  const [sortDirection,setSortDirection] = useState<SortDirection>("desc");
  const [customMetric,setCustomMetric] = useState<CustomMetric>("views");
  const [customPeriod,setCustomPeriod] = useState<CustomPeriod>(7);
  const [appliedCustomSort,setAppliedCustomSort] = useState<{ metric: CustomMetric; period: CustomPeriod } | null>(null);
  const [loadingAll,setLoadingAll] = useState(false);
  const [allLoaded,setAllLoaded] = useState(false);
  const [emailSettings,setEmailSettings] = useState<YoutubeEmailSettings>(DEFAULT_YOUTUBE_EMAIL_SETTINGS);
  const [emailCourses,setEmailCourses] = useState<YoutubeEmailCourse[]>([]);
  const [emailTarget,setEmailTarget] = useState<Analysis | null>(null);
  const [selectedEmailCourseId,setSelectedEmailCourseId] = useState("");
  const [emailComposeError,setEmailComposeError] = useState("");
  const [emailStatusSaving,setEmailStatusSaving] = useState<Set<string>>(new Set());
  const [emailStatusError,setEmailStatusError] = useState("");
  const viewVersion = useRef(0);
  const [detail,setDetail] = useState<Analysis | null>(null);
  const [videos,setVideos] = useState<Video[] | null>(null);
  const [detailError,setDetailError] = useState("");
  const [deleteTarget,setDeleteTarget] = useState<Analysis | null>(null);
  const [deleting,setDeleting] = useState(false);
  const [deleteError,setDeleteError] = useState("");
  const requiresAll=true;
  const visibleRuns=useMemo(()=>{
    const valid = runs.filter(run=>!run.excluded_from_updates && (categoryFilter==="all" || (categoryFilter==="uncategorized" ? run.category===null : run.category===categoryFilter)));
    const sorted = sortBy === "custom" && appliedCustomSort ? sortCustomChannels(valid, appliedCustomSort.metric, appliedCustomSort.period, sortDirection) : sortChannels(valid, sortBy, sortDirection);
    return [...sorted,...runs.filter(run=>run.excluded_from_updates).sort((a,b)=>a.position-b.position || a.channel_id.localeCompare(b.channel_id))];
  },[runs,categoryFilter,sortBy,sortDirection,appliedCustomSort]);
  const reanalysisTargets = useMemo(
    () => runs.filter((run) => !run.excluded_from_updates).sort((left, right) => left.position - right.position || left.channel_id.localeCompare(right.channel_id)),
    [runs],
  );
  const upwardRecommendations = useMemo(
    () => runs
      .filter((run) => !run.excluded_from_updates)
      .map((run) => ({ run, trend: upwardTrend(run) }))
      .filter((item): item is { run: Analysis; trend: NonNullable<ReturnType<typeof upwardTrend>> } => item.trend !== null)
      .sort((left, right) => right.trend.percentPerVideo - left.trend.percentPerVideo || left.run.position - right.run.position)
      .slice(0, 5),
    [runs],
  );
  const urls = inputs(text);
  const invalid = urls.flatMap(url => {
    try { parseSource(url); return []; }
    catch (e) { return [{url,message:errorMessages[e instanceof Error ? e.message : ""] ?? errorMessages.INVALID_URL}]; }
  });

  useEffect(() => {
    const read = () => {
      const params = new URLSearchParams(window.location.search);
      setBatchId(params.get("batchId"));
      setReanalyzeBatch(params.get("reanalyze") === "1");
    };
    read();
    window.addEventListener("popstate",read);
    return () => window.removeEventListener("popstate",read);
  },[]);

  useEffect(() => {
    viewVersion.current++;
    let cancelled=false;
    let timer: ReturnType<typeof setTimeout>;
    const controller=new AbortController();
    async function load() {
      try {
        const data=await api(batchId ? `?batchId=${batchId}` : "",{signal:controller.signal});
        if(cancelled) return;
        const allRuns: Analysis[]=[...data.runs];
        if(requiresAll) {
          let page=data;
          while(page.hasMore) {
            const params=new URLSearchParams({offset:String(allRuns.length)});
            if(batchId) params.set("batchId",batchId);
            page=await api(`?${params}`,{signal:controller.signal});
            if(cancelled) return;
            if(!page.runs.length) throw new Error("전체 채널을 불러오지 못했습니다.");
            allRuns.push(...page.runs);
          }
        }
        setRuns(allRuns);
        setHasMore(!requiresAll && !!data.hasMore);
        setAllLoaded(requiresAll);
        setBatch(data.batch ?? null);
        setRequests(data.requests ?? []);
        setEmailSettings(data.emailSettings ?? DEFAULT_YOUTUBE_EMAIL_SETTINGS);
        setEmailCourses(data.emailCourses ?? []);
        setReanalysisSummary(data.reanalysis ?? {eligibleCount:0,resumable:null});
        setError("");
        setLoading(false);
        setLoadingAll(false);
        if(active(data.batch)) timer=setTimeout(load,2500);
      } catch(e) {
        if(cancelled) return;
        setError(e instanceof Error ? e.message : "분석 조회 실패");
        setLoading(false);
        setLoadingAll(false);
        if(batchId) timer=setTimeout(load,5000);
      }
    }
    void load();
    return () => {cancelled=true;controller.abort();clearTimeout(timer);};
  },[batchId,revision,requiresAll]);

  useEffect(() => {
    if(!detail) return;
    const controller=new AbortController();
    api(`?channelId=${encodeURIComponent(detail.channel_id)}`,{signal:controller.signal})
      .then(data=>setVideos(data.videos))
      .catch(e=>{if(!controller.signal.aborted) setDetailError(e instanceof Error ? e.message : "영상 조회 실패");});
    return ()=>controller.abort();
  },[detail]);

  useEffect(() => {
    if (!reanalyzeBatch || !batchId || !active(batch)) return;
    const stop = () => {
      void fetch("/api/youtube-channels", { method:"PATCH", headers:{"Content-Type":"application/json"}, keepalive:true, body:JSON.stringify({reanalysisAction:"stop",batchId}) });
    };
    window.addEventListener("pagehide",stop);
    return () => window.removeEventListener("pagehide",stop);
  },[reanalyzeBatch,batchId,batch]);

  function watchBatch(id: string, reanalyze = false) {
    window.history.pushState(null,"",`?batchId=${id}${reanalyze ? "&reanalyze=1" : ""}`);
    setBatchId(id);
    setReanalyzeBatch(reanalyze);
    setBatch(null);
    setRequests([]);
  }

  function openAddDialog() {
    if(!batchId || (batch && !active(batch))) {
      window.history.replaceState(null,"",window.location.pathname);
      setBatchId(null);
      setReanalyzeBatch(false);
      setBatch(null);
      setRequests([]);
      setText("");
      setAddError("");
    }
    setAddOpen(true);
  }

  function openDetail(run: Analysis) {
    setVideos(null);
    setDetailError("");
    setDetail(run);
  }

  async function loadMore() {
    const version=viewVersion.current;
    setLoadingMore(true);
    try {
      const params=new URLSearchParams({offset:String(runs.length)});
      if(batchId) params.set("batchId",batchId);
      const data=await api(`?${params}`);
      if(version!==viewVersion.current) return;
      setRuns(previous=>[...new Map([...previous,...data.runs].map((run:Analysis)=>[run.channel_id,run])).values()]);
      setHasMore(!!data.hasMore);
    } catch(e) {
      if(version===viewVersion.current) setError(e instanceof Error ? e.message : "추가 조회 실패");
    } finally { setLoadingMore(false); }
  }

  async function analyze() {
    setSubmitting(true);
    setAddError("");
    try {
      const result=await api("",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({urls:text})});
      watchBatch(result.batchId);
    } catch(e) {
      setAddError(e instanceof Error ? e.message : "분석 요청 실패");
    } finally { setSubmitting(false); }
  }

  async function reanalyzeStoredChannels(action: "start" | "restart" | "resume") {
    setReanalyzingAll(true);
    setReanalysisError("");
    try {
      const result=await api("",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reanalyzeAll:true,reanalysisAction:action,...(action==="resume" ? {batchId:reanalysisSummary.resumable?.id} : {})})});
      watchBatch(result.batchId,true);
    } catch(e) {
      setReanalysisError(e instanceof Error ? e.message : "저장된 채널 재분석을 시작하지 못했습니다.");
    } finally { setReanalyzingAll(false); }
  }

  async function reanalyzeChannel(run: Analysis) {
    setReanalyzingChannelId(run.channel_id);
    setDetailError("");
    try {
      const result = await api("", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({urls:run.channel.url}) }) as {batchId:string};
      watchBatch(result.batchId);
    } catch (caught) {
      setDetailError(caught instanceof Error ? caught.message : "채널 재분석을 시작하지 못했습니다.");
    } finally {
      setReanalyzingChannelId(null);
    }
  }

  async function stopReanalysis() {
    if (!batchId) return;
    try { await api("",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({reanalysisAction:"stop",batchId})}); setRevision(value=>value+1); }
    catch (caught) { setReanalysisError(caught instanceof Error ? caught.message : "재분석 중단을 요청하지 못했습니다."); }
  }

  async function stopAllAnalyses() {
    setStoppingAll(true);
    setStopAllMessage("");
    try {
      const result=await api("",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({analysisAction:"stopAll"})}) as {stoppingCount:number};
      setStopAllMessage(result.stoppingCount ? `${number(result.stoppingCount)}개 분석 작업에 중단을 요청했습니다.` : "현재 실행 중인 분석 작업이 없습니다.");
      setRevision(value=>value+1);
    } catch(caught) {
      setStopAllMessage(caught instanceof Error ? caught.message : "전체 중단을 요청하지 못했습니다.");
    } finally { setStoppingAll(false); }
  }

  async function refreshEngagement() {
    setRefreshingEngagement(true);
    setEngagementMessage("");
    setEngagementError("");
    let updatedCount = 0;
    let cursor: string | null = null;
    try {
      do {
        const result = await api("/refresh-engagement",{
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify(cursor ? {cursor} : {}),
        }) as {updatedCount:number;nextCursor:string|null};
        updatedCount += result.updatedCount;
        cursor = result.nextCursor;
        if(cursor) setEngagementMessage(`${number(updatedCount)}개 채널의 최근 30개 평균을 갱신하는 중입니다.`);
      } while(cursor);
      setEngagementMessage(`저장된 영상 데이터로 ${number(updatedCount)}개 채널의 최근 30개 평균 댓글·좋아요를 갱신했습니다.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "전체 평균을 갱신하지 못했습니다.";
      setEngagementMessage("");
      setEngagementError(updatedCount ? `${message} ${number(updatedCount)}개 채널은 갱신되었습니다. 다시 실행할 수 있습니다.` : message);
    } finally {
      setRevision(value=>value+1);
      setRefreshingEngagement(false);
    }
  }

  async function deleteChannel() {
    if(!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await api(`?channelId=${encodeURIComponent(deleteTarget.channel_id)}`,{method:"DELETE"});
      setRuns(previous=>previous.filter(run=>run.channel_id!==deleteTarget.channel_id));
      if(detail?.channel_id===deleteTarget.channel_id) setDetail(null);
      setDeleteTarget(null);
      setRevision(value=>value+1);
    } catch(e) {
      setDeleteError(e instanceof Error ? e.message : "채널 삭제 실패");
    } finally { setDeleting(false); }
  }

  function updateDetails(channelId: string, details: Pick<Analysis,"alias"|"email"|"category"|"appearance_fee"|"rs_percent"|"memo"|"excluded_from_updates">) {
    setRuns(previous=>previous.map(run=>run.channel_id===channelId ? {...run,...details} : run));
    setDetail(previous=>previous?.channel_id===channelId ? {...previous,...details} : previous);
  }

  async function updateAppearanceRequestEmailSent(run: Analysis, sent: boolean) {
    setEmailStatusSaving(previous=>new Set(previous).add(run.channel_id));
    setEmailStatusError("");
    try {
      const result=await api("",{
        method:"PATCH",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({channelId:run.channel_id,appearanceRequestEmailSent:sent}),
      }) as {appearance_request_email_sent:boolean};
      setRuns(previous=>previous.map(item=>item.channel_id===run.channel_id ? {...item,appearance_request_email_sent:result.appearance_request_email_sent} : item));
      setDetail(previous=>previous?.channel_id===run.channel_id ? {...previous,appearance_request_email_sent:result.appearance_request_email_sent} : previous);
    } catch(caught) {
      setEmailStatusError(caught instanceof Error ? caught.message : "출연신청 메일 발송 여부를 저장하지 못했습니다.");
    } finally {
      setEmailStatusSaving(previous=>{
        const next=new Set(previous);
        next.delete(run.channel_id);
        return next;
      });
    }
  }

  function changeCategoryFilter(next: CategoryFilter) {
    const nextRequiresAll=sortBy!=="position" || next!=="all";
    if(nextRequiresAll!==requiresAll) {
      setLoadingAll(nextRequiresAll);
      if(!nextRequiresAll) setLoading(true);
    }
    setCategoryFilter(next);
  }

  function changeSort(next: ChannelSort) {
    const nextRequiresAll=next!=="position" || categoryFilter!=="all";
    if(nextRequiresAll!==requiresAll) {
      setLoadingAll(nextRequiresAll);
      if(!nextRequiresAll) setLoading(true);
    }
    setSortDirection("desc");
    setSortBy(next);
    if (next !== "custom") setAppliedCustomSort(null);
  }

  function applyCustomSort() {
    setAppliedCustomSort({ metric:customMetric, period:customPeriod });
    setSortDirection("desc");
  }

  function resetCustomSort() {
    setCustomMetric("views");
    setCustomPeriod(7);
    setAppliedCustomSort(null);
    changeSort("position");
  }

  function openEmailComposer(run: Analysis) {
    setEmailTarget(run);
    setSelectedEmailCourseId("");
    setEmailComposeError("");
  }

  function composeEmail() {
    if (!emailTarget?.email) return;
    const course=emailCourses.find(item=>item.id===selectedEmailCourseId);
    if(!course) {
      setEmailComposeError("메일에 사용할 강의를 선택해 주세요.");
      return;
    }
    const url=buildGmailComposeWithAccountChooser(emailTarget.email,{
      subject:emailSettings.email_subject,
      body:emailSettings.email_body,
      signatureMode:emailSettings.signature_mode,
      customSignature:emailSettings.custom_signature,
      course:{
        webinarAt:course.free_webinar_at,
        courseName:course.name,
        instructorName:course.instructor_name,
        channelName:emailTarget.channel.name,
      },
    });
    window.open(url,"_blank","noopener,noreferrer");
    setEmailTarget(null);
  }

  const completed=requests.filter(request=>["completed","failed"].includes(request.status)).length;
  const currentRequest=requests.find(request=>["resolving","fetching_channel","fetching_videos","saving"].includes(request.status)) ?? null;
  const currentRun=currentRequest?.resolved_channel_id ? runs.find(run=>run.channel_id===currentRequest.resolved_channel_id) ?? null : null;
  const analysisPending=!!batchId && (!batch || active(batch));

  return <main className="mx-auto min-h-screen max-w-[1900px] space-y-6 px-4 py-6 sm:px-8">
    <div className="flex flex-wrap items-center justify-end gap-4 pb-5">
      <div className="flex flex-wrap items-center gap-2"><Button variant="outline" asChild><a href="https://app.notion.com/p/546dedee10858312b94e818475d3d9bf" target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4"/>시스템 노바 출연료/RS</a></Button><Button variant="outline" disabled={reanalyzingAll || refreshingEngagement || submitting || analysisPending || loading || !runs.length} onClick={()=>setReanalysisOpen(true)}><RefreshCw className="size-4"/>채널 재분석</Button><Button variant="destructive" disabled={stoppingAll} onClick={()=>void stopAllAnalyses()}>{stoppingAll ? <LoaderCircle className="size-4 animate-spin"/> : <Pause className="size-4"/>}전체 분석 중단 (임시)</Button><Button variant="outline" disabled={refreshingEngagement || reanalyzingAll || analysisPending} onClick={()=>void refreshEngagement()}>{refreshingEngagement ? <LoaderCircle className="size-4 animate-spin"/> : <RefreshCw className="size-4"/>}전체 평균 갱신 (임시)</Button><EmailDraftSettings settings={emailSettings} onSaved={setEmailSettings}/><Button onClick={openAddDialog}>{analysisPending ? <LoaderCircle className="size-4 animate-spin"/> : <Plus className="size-4"/>}{analysisPending ? "분석 중" : "채널 추가"}</Button><Button variant="outline" size="icon" title="새로고침" aria-label="새로고침" onClick={()=>setRevision(value=>value+1)}><RefreshCw className="size-4"/></Button></div>
    </div>

    {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {reanalysisError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{reanalysisError}</p>}
    {reanalyzeBatch && batchId && <p role="status" className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/30 p-3 text-sm">{batch ? <>채널 재분석: {statuses[batch.status] ?? batch.status} · 전체 진행 {completed} / {batch.input_count.toLocaleString("ko-KR")}개 · 현재 {requests.find(request=>["resolving","fetching_channel","fetching_videos","saving"].includes(request.status))?.input_url ?? "다음 채널 대기 중"}</> : "채널 재분석 요청을 확인하는 중입니다."}{active(batch) ? <Button variant="outline" size="sm" onClick={()=>void stopReanalysis()}><Pause className="size-4"/>중단</Button> : null}</p>}
    {engagementError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{engagementError}</p>}
    {engagementMessage && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{engagementMessage}</p>}
    {emailStatusError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{emailStatusError}</p>}
    {stopAllMessage && <p role="status" className="rounded-md border bg-muted/30 p-3 text-sm">{stopAllMessage}</p>}

    <section aria-labelledby="upward-channel-recommendations" className="border-y border-emerald-200/70 bg-emerald-50/35 py-4 dark:border-emerald-900/70 dark:bg-emerald-950/15">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 id="upward-channel-recommendations" className="font-semibold text-emerald-950 dark:text-emerald-100">우상향 추천 채널</h2><p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">최근 5개 모두 1만 회 초과 · 최고·최저 각 2개 제외</p></div>
      {upwardRecommendations.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{upwardRecommendations.map(({run,trend}, index) => {
        const colors = ["border-sky-200 bg-sky-50 text-sky-950 hover:bg-sky-100", "border-emerald-200 bg-emerald-50 text-emerald-950 hover:bg-emerald-100", "border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100", "border-rose-200 bg-rose-50 text-rose-950 hover:bg-rose-100", "border-violet-200 bg-violet-50 text-violet-950 hover:bg-violet-100"];
        return <button type="button" key={run.channel_id} onClick={()=>openDetail(run)} className={`group rounded-xl border p-3 text-left transition-colors dark:border-white/10 dark:bg-white/5 dark:text-foreground dark:hover:bg-white/10 ${colors[index]}`}><div className="flex items-center gap-2.5"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/75 text-xs font-bold tabular-nums shadow-sm dark:bg-background/50">{index+1}</span>{run.channel.thumbnail ? <Image unoptimized src={run.channel.thumbnail} alt="" width={36} height={36} className="size-9 rounded-full" referrerPolicy="no-referrer"/> : <span className="size-9 shrink-0 rounded-full bg-background/60"/>}<span className="min-w-0"><span className="block truncate text-sm font-semibold">{run.channel.name}</span><span className="mt-0.5 block text-xs opacity-75">제외 후 영상 {trend.sampleCount.toLocaleString("ko-KR")}개 · 영상당 +{trend.percentPerVideo.toFixed(1)}%</span></span></div></button>;
      })}</div> : <p className="text-sm text-muted-foreground">우상향 추세를 계산할 채널 데이터가 아직 충분하지 않습니다.</p>}
    </section>

    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {(["up","down"] as const).flatMap(direction=>([7,15] as const).map(period=>{
        const channels = runs.filter(run=>!run.excluded_from_updates).filter(run=>{
          const recent = [...(run.recent_videos ?? [])].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
          if (recent.length < period * 2) return false;
          const average = (videos: Video[]) => videos.reduce((sum,video)=>sum+video.views,0)/videos.length;
          return direction === "up" ? average(recent.slice(0,period)) > average(recent.slice(period,period*2)) : average(recent.slice(0,period)) < average(recent.slice(period,period*2));
        });
        return <section key={`${direction}-${period}`} className="rounded-xl border bg-muted/20 p-4"><h2 className="font-semibold">최근 {period}개 조회수 {direction === "up" ? "상승" : "하락"} 채널</h2>{channels.length ? <div className="mt-3 space-y-2">{channels.map(run=><button type="button" key={run.channel_id} className="flex w-full items-center gap-2 text-left text-sm hover:underline" onClick={()=>openDetail(run)}>{run.channel.thumbnail ? <Image unoptimized src={run.channel.thumbnail} alt="" width={28} height={28} className="size-7 rounded-full" referrerPolicy="no-referrer"/> : <span className="size-7 rounded-full bg-muted"/>}<span className="min-w-0 truncate">{run.channel.name}</span></button>)}</div> : <p className="mt-3 text-sm text-muted-foreground">해당 채널이 없습니다.</p>}</section>;
      }))}
    </section>

    <section className="space-y-4 border-t pt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">누적 채널 분석</h2>
          <p className="mt-1 text-sm text-muted-foreground">새 분석에서는 숏츠를 제외합니다. 기존 채널에도 적용하려면 상단의 숏츠 제외 재분석을 실행하세요.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="youtube-channel-category-filter" className="text-sm font-medium">분류</label>
          <select id="youtube-channel-category-filter" className="h-9 max-w-56 rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" value={categoryFilter} onChange={event=>changeCategoryFilter(event.target.value as CategoryFilter)}>
            <option value="all">전체 분류</option>
            {CHANNEL_CATEGORIES.map(category=><option key={category} value={category}>{category}</option>)}
            <option value="uncategorized">미분류</option>
          </select>
          <label htmlFor="youtube-channel-sort" className="text-sm font-medium">정렬</label>
          <select id="youtube-channel-sort" className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" value={sortBy} onChange={event=>changeSort(event.target.value as ChannelSort)}>
            <option value="position">등록 순서</option>
            <option value="subscribers">구독자 수</option>
            <option value="topViews">최고 조회수</option>
            <option value="exclude1">최고 1개 제외 평균</option>
            <option value="recent20">조회수 · 최근 20개</option>
            <option value="recent30Comments">댓글 · 최근 30개</option>
            <option value="recent30Likes">좋아요 · 최근 30개</option>
            <option value="custom">커스텀 정렬</option>
          </select>
          {sortBy!=="position" && <select aria-label="정렬 방향" className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" value={sortDirection} onChange={event=>setSortDirection(event.target.value as SortDirection)}>
            <option value="desc">높은 순</option>
            <option value="asc">낮은 순</option>
          </select>}
        </div>
      </div>
      {sortBy === "custom" ? <div className="space-y-3 rounded-xl border bg-muted/20 p-3">{(["views","comments","likes"] as CustomMetric[]).map(metric=><div key={metric} className="flex flex-wrap items-center gap-2"><span className="w-12 text-sm font-medium">{metric === "views" ? "조회수" : metric === "comments" ? "댓글" : "좋아요"}</span>{([3,7,15,30] as CustomPeriod[]).map(period=><Button key={period} type="button" size="sm" variant={appliedCustomSort?.metric===metric && appliedCustomSort.period===period ? "default" : "outline"} onClick={()=>{setCustomMetric(metric);setCustomPeriod(period);setAppliedCustomSort({metric,period});setSortDirection("desc");}}>{period}일 이내 높은 순</Button>)}</div>)}<Button type="button" variant="ghost" size="sm" onClick={resetCustomSort}>초기화</Button></div> : null}
      {loading || loadingAll ? <p role="status" className="flex items-center gap-2 py-10 text-sm"><LoaderCircle className="size-4 animate-spin"/>{loadingAll ? "전체 채널을 불러오는 중입니다." : "분석 목록을 불러오는 중입니다."}</p> : requiresAll && !allLoaded ? <div className="flex items-center gap-3 border-y py-8 text-sm"><span>전체 채널을 불러오지 못했습니다.</span><Button variant="outline" size="sm" onClick={()=>{setLoadingAll(true);setRevision(value=>value+1);}}>다시 시도</Button></div> : !runs.length ? <p className="border-y py-12 text-center text-muted-foreground">{active(batch) ? "첫 번째 채널 분석을 기다리고 있습니다." : "분석한 채널이 없습니다."}</p> : !visibleRuns.length ? <p className="border-y py-12 text-center text-muted-foreground">선택한 필터에 해당하는 채널이 없습니다.</p> : <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[1660px] text-sm">
          <thead className="bg-muted/60"><tr>{["채널 / 주소","이메일 / 발송","출연료","RS(%)","전체 / 분석 영상","구독자","조회수","댓글","좋아요","최근 영상 조회수 변화","관리"].map(heading=><th key={heading} className="whitespace-nowrap px-3 py-3 text-left font-medium">{heading}</th>)}</tr></thead>
          <tbody>{visibleRuns.map(run=><tr key={run.channel_id} className={`border-t align-top transition-colors ${run.excluded_from_updates ? "bg-muted/70 text-muted-foreground hover:bg-muted/80" : "hover:bg-muted/20"}`}>
            <td className="min-w-60 max-w-72 px-3 py-4"><a href={run.channel.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 font-semibold hover:underline">{run.channel.thumbnail && <Image unoptimized src={run.channel.thumbnail} alt="" width={36} height={36} className={`size-9 rounded-full ${run.excluded_from_updates ? "grayscale opacity-60" : ""}`} referrerPolicy="no-referrer"/>}<span className="break-words">{run.channel.name}</span><ExternalLink className="size-3 shrink-0"/></a><a href={run.channel.url} target="_blank" rel="noreferrer" className="mt-2 block break-all text-xs text-muted-foreground hover:underline">{displayUrl(run.channel.url)}</a><p className="mt-3 text-xs text-muted-foreground">분류: <span className={run.excluded_from_updates ? "font-medium" : "font-medium text-foreground"}>{run.category ?? "-"}</span></p>{run.excluded_from_updates ? <p className="mt-2 inline-flex rounded-full border bg-background/70 px-2 py-1 text-xs font-medium">유효하지 않은 채널 · 업데이트 제외</p> : null}<div className="mt-2"><ChannelDetailsEditor run={run} onSaved={updateDetails}/></div>{run.warnings.map(warning=><p key={warning} className="mt-2 text-xs text-amber-800">{warning}</p>)}</td>
            <td className="min-w-72 px-3 py-4"><div className="flex items-start gap-3"><div className="min-w-0 flex-1">{run.email ? <button type="button" title="메일에 사용할 강의 선택" className="flex items-start gap-1.5 break-all text-left text-sm text-primary hover:underline" onClick={()=>openEmailComposer(run)}><Mail className="mt-0.5 size-3.5 shrink-0" />{run.email}</button> : <span className="text-muted-foreground">-</span>}</div><label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-muted-foreground" title="출연신청 메일 발송 여부"><Checkbox checked={run.appearance_request_email_sent} disabled={emailStatusSaving.has(run.channel_id)} aria-label={`${run.channel.name} 출연신청 메일 발송 여부`} onCheckedChange={(checked)=>void updateAppearanceRequestEmailSent(run,checked===true)} /><span>발송</span></label></div></td>
            <td className="whitespace-nowrap px-3 py-4 text-right tabular-nums">{run.appearance_fee == null ? "-" : `${number(run.appearance_fee)}원`}</td>
            <td className="whitespace-nowrap px-3 py-4 text-right tabular-nums">{run.rs_percent == null ? "-" : `${run.rs_percent}%`}</td>
            <td className="px-3 py-4 tabular-nums">{number(run.channel.reported)} / {number(run.metrics.count)}</td>
            <td className="px-3 py-4 tabular-nums">{run.channel.subscribers===null ? "비공개" : number(run.channel.subscribers)}</td>
            <td className="min-w-32 px-3 py-4 text-right tabular-nums"><span className="block text-xs text-muted-foreground">최근 3개</span>{number(run.metrics.recent3)}<span className="mt-2 block text-xs text-muted-foreground">최근 7개</span>{number(run.metrics.recent7)}<span className="mt-2 block text-xs text-muted-foreground">최근 20개</span>{number(run.metrics.recent20)}</td>
            <td className="min-w-32 px-3 py-4 text-right tabular-nums"><span className="block text-xs text-muted-foreground">최근 3개</span>{number(run.metrics.recent3Comments)}<span className="mt-2 block text-xs text-muted-foreground">최근 7개</span>{number(run.metrics.recent7Comments)}<span className="mt-2 block text-xs text-muted-foreground">최근 20개</span>{number(run.metrics.recent20Comments)}</td>
            <td className="min-w-32 px-3 py-4 text-right tabular-nums"><span className="block text-xs text-muted-foreground">최근 3개</span>{number(run.metrics.recent3Likes)}<span className="mt-2 block text-xs text-muted-foreground">최근 7개</span>{number(run.metrics.recent7Likes)}<span className="mt-2 block text-xs text-muted-foreground">최근 20개</span>{number(run.metrics.recent20Likes)}</td>
            <td className="min-w-52 px-3 py-4"><YoutubeVideoTrendChart videos={run.recent_videos ?? []} channelId={run.channel_id} compact /></td>
            <td className="px-3 py-4"><div className="flex items-center gap-1"><Button variant="outline" size="sm" onClick={()=>openDetail(run)}>더보기</Button><Button variant="ghost" size="icon-sm" aria-label={`${run.channel.name} 삭제`} title="채널 삭제" disabled={active(batch)} onClick={()=>{setDeleteError("");setDeleteTarget(run);}}><Trash2 className="size-4"/></Button></div></td>
          </tr>)}</tbody>
        </table>
      </div>}
      {!requiresAll && hasMore && <Button variant="outline" disabled={loadingMore} onClick={loadMore}>{loadingMore ? <LoaderCircle className="size-4 animate-spin"/> : null}더 불러오기</Button>}
    </section>

    <Dialog open={reanalysisOpen} onOpenChange={setReanalysisOpen}>
      <DialogContent className="sm:max-w-lg" showCloseButton={!reanalyzingAll}>
        <DialogHeader><DialogTitle>채널 재분석</DialogTitle><DialogDescription>{active(batch) ? "채널을 한 개씩 순서대로 분석하고 있습니다." : `유효하지 않은 채널을 제외한 ${number(reanalysisSummary.eligibleCount)}개 채널을 한 개씩 순서대로 분석합니다.`}</DialogDescription></DialogHeader>
        {active(batch) ? <div className="space-y-4"><div className="rounded-lg border bg-muted/30 p-3"><div className="flex items-center justify-between gap-3"><span className="font-medium">전체 진행률</span><span className="tabular-nums">{completed} / {batch?.input_count ?? 0}</span></div><progress className="mt-3 h-2 w-full accent-primary" value={completed} max={batch?.input_count ?? 1}/></div><div className="rounded-lg border p-4">{currentRun ? <div className="flex items-center gap-3">{currentRun.channel.thumbnail ? <Image unoptimized src={currentRun.channel.thumbnail} alt="" width={48} height={48} className="size-12 rounded-full" referrerPolicy="no-referrer"/> : <div className="size-12 rounded-full bg-muted"/>}<div className="min-w-0"><p className="truncate font-semibold">{currentRun.channel.name}</p><p className="mt-1 text-xs text-muted-foreground">전체 영상 {number(currentRun.channel.reported)}개 · 구독자 {currentRun.channel.subscribers===null ? "비공개" : `${number(currentRun.channel.subscribers)}명`}</p></div></div> : <p className="text-sm text-muted-foreground">채널 정보를 확인하는 중입니다.</p>}<p className="mt-4 text-sm font-medium">현재 작업: {currentRequest ? (statuses[currentRequest.status] ?? currentRequest.status) : "다음 채널 대기 중"}</p>{currentRequest ? <p className="mt-1 break-all text-xs text-muted-foreground">{currentRequest.input_url}</p> : null}</div></div> : <div className="space-y-3">{reanalysisSummary.resumable ? <div className="rounded-lg border bg-muted/30 p-3 text-sm">이전 분석이 {number(reanalysisSummary.resumable.input_count)}개 중 일부까지 완료되었습니다. 12시간 안에는 완료된 채널을 건너뛰고 이어서 진행할 수 있습니다.</div> : null}<div className="rounded-lg border"><div className="border-b px-3 py-2 text-sm font-medium">분석 대상 채널 ({number(reanalysisTargets.length)}개)</div>{reanalysisTargets.length ? <ul className="max-h-72 divide-y overflow-y-auto">{reanalysisTargets.map((run) => <li key={run.channel_id} className="flex items-center gap-3 px-3 py-2"><span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{run.position}</span>{run.channel.thumbnail ? <Image unoptimized src={run.channel.thumbnail} alt="" width={32} height={32} className="size-8 rounded-full" referrerPolicy="no-referrer"/> : <span className="size-8 shrink-0 rounded-full bg-muted"/>}<div className="min-w-0"><p className="truncate text-sm font-medium">{run.channel.name}</p><p className="truncate text-xs text-muted-foreground">{displayUrl(run.channel.url)}</p></div></li>)}</ul> : <p className="px-3 py-6 text-center text-sm text-muted-foreground">분석할 유효 채널이 없습니다.</p>}</div></div>}
        {reanalysisError ? <p role="alert" className="text-sm text-destructive">{reanalysisError}</p> : null}
        <DialogFooter>
          {active(batch) ? <Button variant="outline" onClick={()=>void stopReanalysis()}><Pause className="size-4"/>중단</Button> : null}
          <DialogClose asChild><Button variant="outline" disabled={reanalyzingAll}>취소</Button></DialogClose>
          {!active(batch) && reanalysisSummary.resumable ? <Button variant="outline" disabled={reanalyzingAll} onClick={()=>void reanalyzeStoredChannels("restart")}>처음부터 재분석</Button> : null}
          {!active(batch) ? <Button disabled={reanalyzingAll || !reanalysisSummary.eligibleCount} onClick={()=>void reanalyzeStoredChannels(reanalysisSummary.resumable ? "resume" : "start")}>{reanalyzingAll ? <LoaderCircle className="size-4 animate-spin"/> : <Play className="size-4"/>}{reanalysisSummary.resumable ? "이어서 재분석" : "재분석 시작"}</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={emailTarget!==null} onOpenChange={(open)=>{if(!open){setEmailTarget(null);setEmailComposeError("");}}}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>이메일 보내기</DialogTitle>
          <DialogDescription className="sr-only">메일에 포함할 강의를 선택합니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-2">
            <span className="text-sm font-medium">받는 사람</span>
            <p className="break-all rounded-lg border bg-muted/30 px-3 py-2 text-sm">{emailTarget?.email}</p>
          </div>
          <div className="space-y-2">
            <label htmlFor="youtube-email-course" className="text-sm font-medium">강의</label>
            <Select value={selectedEmailCourseId} onValueChange={(value)=>{setSelectedEmailCourseId(value);setEmailComposeError("");}}>
              <SelectTrigger id="youtube-email-course" className="w-full">
                <SelectValue placeholder={emailCourses.length ? "강의를 선택하세요" : "선택할 강의가 없습니다"} />
              </SelectTrigger>
              <SelectContent>
                {emailCourses.map(course=><SelectItem key={course.id} value={course.id}>{course.instructor_name || "강사 미입력"} · {course.name} · {courseDate(course.free_webinar_at)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {emailComposeError ? <p role="alert" className="text-sm text-destructive">{emailComposeError}</p> : null}
        </div>
        <DialogFooter>
          <DialogClose asChild><Button type="button" variant="outline">취소</Button></DialogClose>
          <Button type="button" disabled={!selectedEmailCourseId || !emailCourses.length} onClick={composeEmail}>
            <Mail className="size-4" />
            Gmail로 작성
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={addOpen} onOpenChange={setAddOpen}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>채널 추가</DialogTitle><DialogDescription>YouTube 채널 또는 영상 URL을 입력하면 분석 후 누적 목록 하단에 추가됩니다. 이미 등록된 채널은 기존 위치에서 업데이트됩니다.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3"><label htmlFor="youtube-urls" className="font-semibold">분석할 YouTube URL</label><span className={urls.length>maxUrls ? "text-sm text-red-700" : "text-sm text-muted-foreground"}>{urls.length.toLocaleString("ko-KR")} / {maxUrls}</span></div>
          <textarea id="youtube-urls" value={text} onChange={event=>setText(event.target.value)} rows={6} maxLength={100000} disabled={!!batchId} placeholder={"https://www.youtube.com/@채널이름\nhttps://www.youtube.com/watch?v=xxxxxxxxxxx"} className="w-full resize-y rounded-md border bg-background p-3 text-sm leading-6 focus:outline-2 focus:outline-red-500 disabled:opacity-60" />
          {invalid.length>0 && <ul className="space-y-1 text-sm text-amber-800">{invalid.slice(0,5).map(({url,message})=><li key={url} className="break-all">{url}: {message}</li>)}{invalid.length>5 && <li>외 {(invalid.length-5).toLocaleString("ko-KR")}개</li>}</ul>}
          {addError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{addError}</p>}
          {batch && <div className="space-y-2 rounded-md bg-muted/40 p-3 text-sm" aria-live="polite"><div className="flex flex-wrap gap-x-5 gap-y-2"><strong>{statuses[batch.status]}</strong><span>입력 {batch.input_count.toLocaleString("ko-KR")}개</span><span>고유 채널 {batch.unique_channel_count.toLocaleString("ko-KR")}개</span><span>처리 {completed} / {batch.input_count.toLocaleString("ko-KR")}</span>{batch.completed_at && <span>완료 {date(batch.completed_at)}</span>}</div><progress aria-label="분석 진행률" value={completed} max={batch.input_count} className="h-2 w-full accent-red-600"/></div>}
          {requests.length>0 && <details open className="text-sm"><summary className="cursor-pointer py-2">URL별 처리 상태 ({requests.length.toLocaleString("ko-KR")})</summary><ul className="max-h-48 space-y-2 overflow-auto py-2">{requests.map(request=><li key={request.id} className="flex flex-wrap gap-2 border-b pb-2"><span className="min-w-0 flex-1 break-all">{displayUrl(request.input_url)}</span><span className={request.status==="failed" ? "text-red-700" : "text-emerald-700"}>{statuses[request.status]}</span>{request.error_code && <p className="w-full text-red-700">{errorMessages[request.error_code] ?? "분석에 실패했습니다."}</p>}</li>)}</ul></details>}
        </div>
        <DialogFooter><DialogClose asChild><Button variant="outline">닫기</Button></DialogClose><Button onClick={analyze} disabled={submitting || !!batchId || !urls.length || urls.length>maxUrls}>{submitting ? <LoaderCircle className="size-4 animate-spin"/> : <Play className="size-4"/>}분석 시작</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={!!detail} onOpenChange={open=>{if(!open) setDetail(null);}}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader><div className="flex flex-wrap items-center justify-between gap-3"><DialogTitle>{detail?.channel.name}</DialogTitle>{detail ? <Button type="button" size="sm" disabled={reanalyzingChannelId===detail.channel_id || active(batch)} onClick={()=>void reanalyzeChannel(detail)}>{reanalyzingChannelId===detail.channel_id ? <LoaderCircle className="size-4 animate-spin"/> : <RefreshCw className="size-4"/>}채널 재분석</Button> : null}</div><DialogDescription>최근 분석 영상 {Math.min(detail?.metrics.count ?? 0,50).toLocaleString("ko-KR")}개 · {detail ? date(detail.last_analyzed_at) : ""} 기준</DialogDescription></DialogHeader>
        {detail && <section aria-label="최고 조회 영상 요약" className="grid gap-3 sm:grid-cols-3">
          <div className="min-w-0 rounded-lg border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">최고 조회 영상</p>{detail.metrics.top ? <a href={`https://www.youtube.com/watch?v=${detail.metrics.top.id}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-start gap-1.5 break-words font-medium text-blue-700 hover:underline">{detail.metrics.top.title}<ExternalLink className="mt-0.5 size-3.5 shrink-0" /></a> : <p className="mt-2 font-medium">-</p>}</div>
          <div className="rounded-lg border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">최고 조회수</p><p className="mt-2 text-xl font-semibold tabular-nums">{number(detail.metrics.top?.views)}</p></div>
          <div className="rounded-lg border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">최고 1개 제외 평균 조회수</p><p className="mt-2 text-xl font-semibold tabular-nums">{number(detail.metrics.exclude1)}</p></div>
        </section>}
        {detail ? <section className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_15rem]">
          <div>{videos === null ? <div className="rounded-xl border bg-muted/20 p-4 text-sm text-muted-foreground">조회수 변화를 불러오는 중입니다.</div> : <YoutubeVideoTrendChart videos={videos ?? []} />}</div>
          <div className="rounded-xl border bg-muted/20 p-4 text-sm leading-6"><p className="text-xs text-muted-foreground">분석 이력</p><p className="mt-2">등록 {date(detail.first_analyzed_at)}</p><p>업데이트 {date(detail.last_analyzed_at)}</p></div>
        </section> : null}
        {detail?.memo ? <section aria-label="채널 메모" className="rounded-lg border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">메모</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{detail.memo}</p></section> : null}
        {detailError ? <p role="alert" className="text-red-700">{detailError}</p> : videos===null ? <p>영상을 불러오는 중입니다.</p> : !videos.length ? <p>분석된 공개 영상이 없습니다.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[540px] text-sm"><thead><tr>{["영상","게시일","조회수","좋아요","댓글"].map(heading=><th key={heading} className="border-b p-2 text-left">{heading}</th>)}</tr></thead><tbody>{videos.map(video=><tr key={video.id}><td className="max-w-96 border-b p-2"><a className="text-blue-700 hover:underline" href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noreferrer">{video.title}</a></td><td className="whitespace-nowrap border-b p-2">{new Date(video.publishedAt).toLocaleDateString("ko-KR")}</td>{[video.views,video.likes,video.comments].map((value,index)=><td key={index} className="border-b p-2 text-right tabular-nums">{number(value)}</td>)}</tr>)}</tbody></table></div>}
      </DialogContent>
    </Dialog>

    <AlertDialog open={!!deleteTarget} onOpenChange={open=>{if(!open && !deleting){setDeleteTarget(null);setDeleteError("");}}}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>채널을 삭제할까요?</AlertDialogTitle>
          <AlertDialogDescription><strong>{deleteTarget?.channel.name}</strong>의 분석 정보와 저장된 영상이 누적 목록에서 삭제됩니다. 같은 채널을 다시 분석하면 목록 하단에 새로 추가됩니다.</AlertDialogDescription>
        </AlertDialogHeader>
        {deleteError && <p role="alert" className="text-sm text-red-700">{deleteError}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>취소</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={deleting} onClick={event=>{event.preventDefault();void deleteChannel();}}>{deleting ? <LoaderCircle className="size-4 animate-spin"/> : <Trash2 className="size-4"/>}{deleting ? "삭제 중…" : "삭제"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </main>;
}
