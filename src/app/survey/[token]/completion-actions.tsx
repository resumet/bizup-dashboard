"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import { CalendarPlus, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { calendarEvent, type SurveyLecture } from "@/lib/course-operations/survey-kakao";
import { truncateKakaoShareText } from "@/lib/course-operations/share";

const key = process.env.NEXT_PUBLIC_KAKAO_JAVASCRIPT_KEY?.trim();

export function CompletionActions({ lecture, token, submissionId, calendarEnabled, result }: {
  lecture: SurveyLecture; token: string; submissionId: string; calendarEnabled: boolean; result?: string;
}) {
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(result === "expired" || result === "failed");
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const text = [lecture.text, lecture.url].filter(Boolean).join("\n");
  const automatic = calendarEnabled && calendarEvent(lecture) && result !== "expired" && result !== "failed";
  useEffect(() => {
    if (!result) return;
    if (result === "added") toast("톡캘린더에 특강 일정을 추가했습니다.");
    else if (result === "cancelled") toast("일정 등록을 취소했습니다.", { tone: "info" });
    else {
      toast("자동 등록을 완료하지 못했습니다. 톡캘린더에서 일정을 확인해 주세요.", { tone: "error" });
    }
  }, [result]);

  async function copy() {
    try { await navigator.clipboard.writeText(text); toast("특강 정보를 복사했습니다."); }
    catch { setManual(true); toast("아래 특강 정보를 선택해 복사해 주세요.", { tone: "info" }); }
  }
  async function share() {
    if (ready && window.Kakao?.isInitialized()) {
      try {
        await window.Kakao.Share.sendDefault({ objectType: "text", text: truncateKakaoShareText(lecture.text),
          link: { webUrl: lecture.url, mobileWebUrl: lecture.url }, buttonTitle: "무료특강 신청하기" });
        return;
      } catch { setManual(true); }
    }
    if (navigator.share) {
      try { await navigator.share({ title: lecture.name, text: lecture.text, url: lecture.url }); return; }
      catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
    }
    setManual(true);
    await copy();
  }
  return <div className="grid gap-3 border-t pt-5">
    {key && <Script src="https://t1.kakaocdn.net/kakao_js_sdk/2.8.2/kakao.min.js" crossOrigin="anonymous" onReady={() => {
      try {
        if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(key);
        setReady(!!window.Kakao?.isInitialized());
      } catch { setReady(false); }
    }} />}
    {lecture.schedule && <p className="text-center text-sm font-medium">{lecture.schedule}</p>}
    <Button type="button" size="lg" className="w-full bg-[#FEE500] text-[#191919] hover:bg-[#f4dc00]" disabled={!lecture.url} onClick={share}>
      <MessageCircle fill="currentColor" />카카오톡으로 강의공유하기
    </Button>
    {!lecture.url && <p className="text-sm text-muted-foreground">무료특강 신청 링크가 아직 등록되지 않았습니다.</p>}
    {manual && <div className="text-sm"><p>카카오톡 대화방에 아래 내용을 붙여넣어 주세요.</p>
      <p className="mt-2 select-all whitespace-pre-wrap wrap-anywhere rounded-lg bg-muted p-3">{text}</p></div>}
    <Button type="button" size="lg" variant="outline" className="w-full" disabled={!lecture.start || result === "added"}
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <CalendarPlus />{result === "added" ? "카카오캘린더에 추가됨" : "카카오캘린더에 추가하기"}
    </Button>
    {!lecture.start && <p className="text-sm text-muted-foreground">특강 일정이 아직 정해지지 않았습니다.</p>}
    {expanded && (automatic ? <form method="post" action="/api/survey/calendar" onSubmit={() => setBusy(true)} className="grid gap-3 rounded-lg bg-muted p-4 text-sm">
      <input type="hidden" name="tokenId" value={token} />
      <input type="hidden" name="submissionId" value={submissionId} />
      <Button type="submit" disabled={busy}>{busy ? "연결 중…" : "카카오 로그인 후 일정 등록"}</Button>
    </form> : <div className="grid gap-3 rounded-lg bg-muted p-4 text-sm">
      <p>특강 정보를 복사한 뒤 톡캘린더에서 위 날짜와 시간에 일정을 추가해 주세요.</p>
      <Button type="button" variant="outline" onClick={copy}>특강 정보 복사</Button>
      <Button asChild><a href="https://calendar.kakao.com/" target="_blank" rel="noopener noreferrer">톡캘린더 열기</a></Button>
    </div>)}
  </div>;
}
