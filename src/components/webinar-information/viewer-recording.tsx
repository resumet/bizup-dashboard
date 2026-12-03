"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { SAMPLE_WINDOW_MS, viewerRows, viewerSlots, type ViewerSample } from "@/lib/webinar-information/viewers";

const resultLabels = { not_live: "방송 전·종료", unavailable: "수치 미제공", invalid_link: "주소 확인 필요", api_error: "조회 실패" };
const timeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export function ViewerRecording({ courseId, day, canStart }: { courseId: string; day: string; canStart: boolean }) {
  const [startedAt, setStartedAt] = useState("");
  const [samples, setSamples] = useState<ViewerSample[]>([]);
  const [now, setNow] = useState(0);
  const [error, setError] = useState(false);
  const [starting, setStarting] = useState(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    const result = await createClient().from("webinar_viewer_recordings")
      .select("started_at,webinar_viewer_samples(scheduled_at,measured_at,viewers,status)")
      .eq("course_id", courseId).eq("webinar_day", day).maybeSingle();
    if (request !== sequence.current) return;
    setNow(Date.now());
    setError(Boolean(result.error));
    if (!result.error) {
      setStartedAt(result.data?.started_at ?? "");
      setSamples((result.data?.webinar_viewer_samples ?? []) as ViewerSample[]);
    }
  }, [courseId, day]);

  useEffect(() => {
    const slots = viewerSlots(day);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const initial = window.setTimeout(onVisible, 0);
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= slots[0].at && time <= slots.at(-1)!.at + SAMPLE_WINDOW_MS + 30_000) onVisible();
    }, 15_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [day, refresh]);

  async function startRecording() {
    setStarting(true);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/webinar-information/viewer-recording`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "기록을 시작하지 못했습니다.");
      sequence.current++;
      setStartedAt(result.startedAt);
      toast("시청자 수 기록을 시작했습니다.");
      await refresh();
    } catch (e) { toast(e instanceof Error ? e.message : "기록을 시작하지 못했습니다.", { tone: "error" }); }
    finally { setStarting(false); }
  }

  const rows = viewerRows(day, samples);
  const last = rows.at(-1)!;
  const ended = now >= last.at + SAMPLE_WINDOW_MS || Boolean(last.sample);
  return <Card className="mx-auto mt-6 max-w-5xl">
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b">
      <CardTitle>시간대별 유튜브 동시 시청자 수</CardTitle>
      <Button type="button" onClick={startRecording} disabled={!now || error || starting || !!startedAt || !canStart || now >= last.at + 60_000}>
        {starting ? "시작 중…" : startedAt ? (ended ? "기록 종료" : "기록 중") : "기록 시작"}
      </Button>
    </CardHeader>
    <CardContent>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">기록을 불러오지 못했습니다. <button type="button" className="underline" onClick={refresh}>다시 조회</button></p>}
      {!canStart && !startedAt && <p className="mb-3 text-sm text-muted-foreground">유튜브 라이브 영상 주소를 입력하고 저장해 주세요.</p>}
      <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">{day} 웨비나 시청자 기록 (한국시간)</caption>
        <thead><tr className="border-b text-muted-foreground">
          <th scope="col" className="py-2 text-left">예정 시각</th><th scope="col">측정 시각</th>
          <th scope="col" className="text-right">동시 시청자</th><th scope="col" className="text-right">직전 측정 대비</th>
        </tr></thead>
        <tbody>{rows.map(({ at, label, sample, delta }) => {
          const missed = now >= at + SAMPLE_WINDOW_MS || (startedAt && Date.parse(startedAt) >= at + 60_000);
          let count = missed ? "미기록" : startedAt ? "측정 예정" : "대기";
          if (sample) count = sample.status === "measured" ? `${sample.viewers?.toLocaleString("ko-KR")}명` : resultLabels[sample.status];
          return <tr key={at} className="border-b last:border-0">
            <th scope="row" className="py-2.5 text-left font-medium">{label}</th>
            <td className="text-center">{sample ? timeFormat.format(new Date(sample.measured_at)) : "—"}</td>
            <td className="text-right">{count}</td>
            <td className="text-right">{delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta.toLocaleString("ko-KR")}명`}</td>
          </tr>;
        })}</tbody>
      </table>
    </CardContent>
  </Card>;
}
