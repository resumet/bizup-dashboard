"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adPerformanceOutcomeSummary, getAdPerformanceOutcome, type AdPerformanceWebinarOutcome } from "@/lib/ad-performance/outcome-summary";
import type { AdPerformanceDailyMetric } from "@/lib/ad-performance/types";

export function AdPerformanceOutcomeCard({ metrics, webinar = null, courseId, error, collapsible = false }: {
  metrics: AdPerformanceDailyMetric[];
  webinar?: AdPerformanceWebinarOutcome | null;
  courseId?: string;
  error?: string;
  collapsible?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const isOpen = !collapsible || expanded;
  const summary = adPerformanceOutcomeSummary(metrics, webinar);
  return <Card className="mt-3">
    <CardHeader className="flex flex-row items-center justify-between gap-3">
      <CardTitle>성과 요약</CardTitle>
      {collapsible ? <Button type="button" variant="ghost" size="sm"
        aria-expanded={expanded} aria-controls={contentId}
        aria-label={`성과 요약 ${expanded ? "접기" : "펼치기"}`}
        onClick={() => setExpanded((current) => !current)}>
        {expanded ? "접기" : "펼치기"}
        <ChevronDown className={expanded ? "rotate-180 transition-transform" : "transition-transform"} />
      </Button> : null}
    </CardHeader>
    <CardContent id={contentId} hidden={!isOpen} className="space-y-3">
      <p className="text-sm leading-7">{summary.split(/\(([^)]*)\)/gu).map((part, index) => index % 2 === 1
        ? <span key={index}>(<mark className="box-decoration-clone rounded-sm bg-yellow-200 px-1 font-bold text-neutral-950 underline underline-offset-2">{part}</mark>)</span>
        : part)}</p>
      {!collapsible && <AdPerformanceOutcomeMetrics metrics={metrics} webinar={webinar} />}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {courseId === undefined ? null : courseId ? <Link href={`/services/course-webinars/${courseId}`} className="text-sm font-medium text-primary hover:underline">라이브 웨비나 실적 확인</Link>
        : <p className="text-sm text-muted-foreground">사전설정에서 강의를 연결하면 라이브 웨비나 실적이 표시됩니다.</p>}
    </CardContent>
  </Card>;
}

export function AdPerformanceOutcomeMetrics({ metrics, webinar, leadingCards }: {
  metrics: AdPerformanceDailyMetric[]; webinar?: AdPerformanceWebinarOutcome | null;
  leadingCards?: { title: string; value: string; details: string[] }[];
}) {
  const outcome = getAdPerformanceOutcome(metrics, webinar ?? null);
  const format = (value: number | null, unit: string) => value === null ? "미입력" : `${value.toLocaleString("ko-KR")}${unit}`;
  const ratio = (value: number | null, unit = "%") => value === null ? "계산 불가" : `${value.toLocaleString("ko-KR", { maximumFractionDigits: unit === "배" ? 2 : 1 })}${unit}`;
  const cards = [
    ...(leadingCards ?? []),
    { title: "DB 접수", value: format(outcome.databaseLeads, "건"), details: [] },
    { title: "톡방 인원", value: format(outcome.chatMembers, "명"), details: [`DB 대비 ${ratio(outcome.chatToDb)}`] },
    { title: "라이브 최대 인원", value: format(outcome.livePeak, "명"), details: [`DB 대비 ${ratio(outcome.liveToDb)}`, `톡방 대비 ${ratio(outcome.liveToChat)}`] },
    { title: "결제 인원", value: format(outcome.payments, "명"), details: [`DB 대비 ${ratio(outcome.paymentToDb)}`, `톡방 대비 ${ratio(outcome.paymentToChat)}`, `라이브 대비 ${ratio(outcome.paymentToLive)}`] },
    { title: "전체 매출", value: format(outcome.revenue, "원"), details: [`광고비 대비 ${ratio(outcome.revenueMultiple, "배")}`] },
  ];
  return (
      <div role="group" aria-label="성과 단계별 카드" tabIndex={leadingCards ? 0 : undefined}
        className={leadingCards
          ? "grid auto-cols-[minmax(max-content,1fr)] grid-flow-col gap-2 overflow-x-auto whitespace-nowrap p-px"
          : "grid gap-3 sm:grid-cols-2 xl:grid-cols-5"}>
        {cards.map((card) => <Card key={card.title} size="sm" className={leadingCards ? "min-w-28" : "min-w-0 bg-muted/20"}>
          <CardHeader><CardTitle>{card.title}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="break-words text-xl font-semibold tabular-nums">{card.value}</p>
            {card.details.length ? <ul className="space-y-1 text-xs text-muted-foreground">{card.details.map((detail) => <li key={detail}>{detail}</li>)}</ul> : null}
          </CardContent>
        </Card>)}
      </div>
  );
}
