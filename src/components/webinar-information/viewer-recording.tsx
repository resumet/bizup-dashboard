"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { toKoreaTime } from "@/lib/course-operations/schedule";
import { VIEWER_START_TIMES, nextViewerSlot, viewerRows, viewerSchedule, viewerStartAt, type RecordingStatus, type ViewerSample, type ViewerStartChoice } from "@/lib/webinar-information/viewers";
import { ViewerTrendChart } from "./viewer-trend-chart";

const resultLabels = { not_live: "방송 전·종료", unavailable: "수치 미제공", invalid_link: "주소 확인 필요", api_error: "조회 실패" };
const timeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const slotFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const statusLabels = { waiting: "방송 대기 중", live: "기록 중", ended: "방송 종료", stopped: "기록 중지", legacy: "이전 일정 기록" };

export function ViewerRecording({ courseId, day, webinarAt, instructorName, canStart, children }: { courseId: string; day: string; webinarAt: string; instructorName: string; canStart: boolean; children: ReactNode }) {
  const [choice, setChoice] = useState<ViewerStartChoice>("course");
  const [scheduledStartAt, setScheduledStartAt] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState("");
  const [status, setStatus] = useState<RecordingStatus | null>(null);
  const [endedAt, setEndedAt] = useState<string | null>(null);
  const [samples, setSamples] = useState<ViewerSample[]>([]);
  const [peak, setPeak] = useState<{ count: number | null; at: string | null }>({ count: null, at: null });
  const [expectedPeakMinutes, setExpectedPeakMinutes] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState(false);
  const [starting, setStarting] = useState(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    const client = createClient();
    const [result, history] = await Promise.all([
      client.from("webinar_viewer_recordings")
        .select("started_at,scheduled_start_at,recording_status,live_ended_at,peak_viewers,peak_measured_at,webinar_viewer_samples(scheduled_at,measured_at,viewers,status)")
        .eq("course_id", courseId).eq("webinar_day", day).maybeSingle(),
      client.from("webinar_viewer_recordings")
        .select("webinar_day,scheduled_start_at,peak_measured_at,courses!inner(instructor_name)")
        .eq("courses.instructor_name", instructorName).not("scheduled_start_at", "is", null).not("peak_measured_at", "is", null)
        .neq("course_id", courseId),
    ]);
    if (request !== sequence.current) return;
    setNow(Date.now());
    setError(Boolean(result.error));
    if (!result.error) {
      setStartedAt(result.data?.started_at ?? "");
      setScheduledStartAt(result.data?.scheduled_start_at ?? null);
      setStatus(result.data?.recording_status ?? null);
      setEndedAt(result.data?.live_ended_at ?? null);
      setPeak({ count: result.data?.peak_viewers ?? null, at: result.data?.peak_measured_at ?? null });
      setSamples((result.data?.webinar_viewer_samples ?? []) as ViewerSample[]);
      const durations = (history.data ?? []).map(row => {
        const start = Date.parse(row.scheduled_start_at);
        const peakAt = Date.parse(row.peak_measured_at);
        return Number.isFinite(start) && Number.isFinite(peakAt) && peakAt >= start ? (peakAt - start) / 60_000 : null;
      }).filter((value): value is number => value !== null);
      setExpectedPeakMinutes(durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : null);
    }
  }, [courseId, day, instructorName]);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const initial = window.setTimeout(onVisible, 0);
    const timer = status === "ended" || status === "stopped" ? undefined : window.setInterval(onVisible, 15_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [status, refresh]);

  async function startRecording() {
    setStarting(true);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/webinar-information/viewer-recording?startTime=${encodeURIComponent(choice)}`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "기록을 시작하지 못했습니다.");
      sequence.current++;
      setStartedAt(result.startedAt);
      setScheduledStartAt(result.scheduledStartAt);
      toast("시청자 수 기록을 시작했습니다.");
      await refresh();
    } catch (e) { toast(e instanceof Error ? e.message : "기록을 시작하지 못했습니다.", { tone: "error" }); }
    finally { setStarting(false); }
  }

  const rows = viewerRows(samples);
  const last = rows.at(-1)?.sample;
  const courseTime = toKoreaTime(webinarAt);
  const recordingStart = startedAt ? scheduledStartAt : viewerStartAt(day, webinarAt, choice);
  const schedule = viewerSchedule(day, recordingStart);
  const upcoming = status === "waiting" || status === "live"
    ? nextViewerSlot(schedule, Math.max(Math.floor(now / 60_000) * 60_000, last ? Date.parse(last.scheduled_at) + 1 : 0))
    : null;
  return <Card className="mt-6 w-full">
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b">
      <CardTitle>시간대별 유튜브 동시 시청자 수</CardTitle>
      <div className="flex flex-wrap items-center gap-2">
        {startedAt && scheduledStartAt && <span className="text-sm">웨비나 시작 {toKoreaTime(scheduledStartAt)}</span>}
        {!startedAt && (
          <label className="flex items-center gap-2 text-sm">
            웨비나 시작 시각
            <select className="h-9 rounded-md border bg-background px-2" value={choice} disabled={!now || starting || error}
              onChange={event => setChoice(event.target.value as ViewerStartChoice)}>
              <option value="course">강의 설정 ({courseTime})</option>
              {VIEWER_START_TIMES.filter(time => time !== courseTime).map(time => <option key={time} value={time}>{time}</option>)}
            </select>
          </label>
        )}
        <Button type="button" onClick={startRecording} disabled={!now || error || starting || !!startedAt || !canStart}>
          {starting ? "시작 중…" : status ? statusLabels[status] : "기록 시작"}
        </Button>
      </div>
    </CardHeader>
    <CardContent>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">기록을 불러오지 못했습니다. <button type="button" className="underline" onClick={refresh}>다시 조회</button></p>}
      {!canStart && !startedAt && <p className="mb-3 text-sm text-muted-foreground">유튜브 라이브 영상 주소를 입력하고 저장해 주세요.</p>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          {!error && now > 0 && <ViewerTrendChart samples={rows.map(row => row.sample)} peak={peak.count} peakAt={peak.at} expectedPeakMinutes={expectedPeakMinutes} interval={schedule.interval} webinarStart={Date.parse(recordingStart ?? webinarAt)} />}
          {children}
        </div>
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">{day} 웨비나 시청자 기록 (한국시간)</caption>
            <thead><tr className="border-b text-muted-foreground">
              <th scope="col" className="py-2 text-left">예정 시각</th><th scope="col">측정 시각</th>
              <th scope="col" className="text-right">동시 시청자</th><th scope="col" className="text-right">직전 측정 대비</th>
            </tr></thead>
            <tbody>{rows.map(({ sample, delta }) => {
              const count = sample.status === "measured" ? `${sample.viewers?.toLocaleString("ko-KR")}명`
                : sample.status === "not_live" && status !== "legacy" ? "방송 대기" : resultLabels[sample.status];
              return <tr key={sample.scheduled_at} className="border-b last:border-0">
                <th scope="row" className="py-2.5 text-left font-medium">{slotFormat.format(new Date(sample.scheduled_at))}</th>
                <td className="text-center">{timeFormat.format(new Date(sample.measured_at))}</td>
                <td className="text-right">{count}</td>
                <td className="text-right">{delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta.toLocaleString("ko-KR")}명`}</td>
              </tr>;
            })}
              {upcoming !== null && <tr><th scope="row" className="py-2.5 text-left font-medium">{slotFormat.format(upcoming)}</th><td className="text-center">—</td><td className="text-right">측정 예정</td><td className="text-right">—</td></tr>}
              {!startedAt && !error && <tr><td colSpan={4} className="py-3 text-muted-foreground">기록 시작을 누르면 시작 시각 10분 전({slotFormat.format(schedule.first)}, 한국시간)부터 5분마다 측정합니다.</td></tr>}
            </tbody>
          </table>
          {endedAt && <p className="mt-3 text-sm text-muted-foreground">방송 종료 · {slotFormat.format(new Date(endedAt))}</p>}
        </div>
      </div>
    </CardContent>
  </Card>;
}
