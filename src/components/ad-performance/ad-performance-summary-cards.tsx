import type { CSSProperties, ReactNode } from "react";
import { chatAudienceAlert } from "@/lib/ad-performance/chat-alert";
import { ChatAudienceNotice } from "./chat-audience-notice";
import { getAdPerformanceOutcome, type AdPerformanceWebinarOutcome } from "@/lib/ad-performance/outcome-summary";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { chatRoomTarget, forecastPaidLeads, summarizeAdPerformance, summarizeOrganicChannels } from "@/lib/ad-performance/calculation";
import type { AdPerformanceDailyMetric, AdPerformanceOrganicChannel } from "@/lib/ad-performance/types";

const number = new Intl.NumberFormat("ko-KR");
const formatWon = (value: number | null) => value === null ? "—" : `${number.format(Math.round(value))}원`;
const unitCost = (spend: number, count: number) => count > 0 ? spend / count : null;
const percentage = (value: number, total: number) => total > 0
  ? `${(value / total * 100).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%` : "—";

type MetricColumn = {
  key: string;
  label: string;
  value: string;
  detail?: string;
  valueLabel: string;
  detailLabel?: string;
};

function MetricCard({ title, columns, footer }: {
  title: string;
  columns: MetricColumn[];
  footer?: ReactNode;
}) {
  const style: CSSProperties = { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` };
  return <Card size="sm" role="group" aria-label={title} className="min-w-0 rounded-lg py-4 [--card-spacing:--spacing(4)]">
    <CardHeader><CardTitle className="text-base font-semibold">{title}</CardTitle></CardHeader>
    <CardContent className="flex flex-1 flex-col gap-4">
      <div className="min-w-0">
        <dl className="grid gap-x-3 gap-y-4" style={style}>
          {columns.map((column) => <div key={column.key} className="min-w-0 space-y-3">
            <dt className="truncate text-sm font-medium" title={column.label}>{column.label}</dt>
            <dd className="break-words text-sm font-semibold tabular-nums" aria-label={column.valueLabel}>{column.value}</dd>
            {column.detail === undefined ? null : <dd className="break-words text-xs tabular-nums text-muted-foreground" aria-label={column.detailLabel} title={column.detailLabel}>{column.detail}</dd>}
          </div>)}
        </dl>
      </div>
      {footer ? <div className="mt-auto text-xs text-muted-foreground">{footer}</div> : null}
    </CardContent>
  </Card>;
}

type SummaryProps = {
  metrics: AdPerformanceDailyMetric[];
  totalBudget: number;
  organicChannels?: AdPerformanceOrganicChannel[];
};

type OverviewItem = { label: string; value: string; details?: string[]; hint?: string };

function OverviewGroup({ title, items, children }: { title: string; items: OverviewItem[]; children?: ReactNode }) {
  return <Card size="sm" role="group" aria-label={title} className="@container min-w-0">
    <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
    <CardContent className="flex flex-1 flex-col gap-2">
      {children}
      <dl className={items.length === 2 ? "grid w-full flex-1 grid-cols-2 gap-2" : "grid w-full flex-1 gap-2 @min-[420px]:grid-cols-3"}>
        {items.map(item => <div key={item.label} title={item.hint}
          className={`flex min-w-0 gap-1.5 rounded-lg bg-muted/60 px-2.5 ${items.length === 2
            ? "flex-col py-3"
            : "flex-wrap items-center justify-between py-1.5 @min-[420px]:flex-col @min-[420px]:items-start @min-[420px]:justify-start @min-[420px]:py-3"}`}>
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className="break-words text-base font-semibold tabular-nums">{item.value}</dd>
          {item.details?.map(detail => <dd key={detail} className="text-xs tabular-nums text-muted-foreground">{detail}</dd>)}
        </div>)}
      </dl>
    </CardContent>
  </Card>;
}

export function AdPerformanceOverviewCards({ metrics, totalBudget, organicChannels = [], webinar }: SummaryProps & {
  webinar: AdPerformanceWebinarOutcome | null;
}) {
  const summary = summarizeAdPerformance(metrics, totalBudget);
  const outcome = getAdPerformanceOutcome(metrics, webinar);
  const forecast = forecastPaidLeads(summary, totalBudget);
  const leads = (value: number | null) => value === null ? "—" : `${number.format(value)}건`;
  const target = chatRoomTarget(metrics, totalBudget);
  const people = (count: number | null) => count === null ? "미입력" : `${number.format(count)}명`;
  const rate = (value: number | null) => value === null ? "—" : value.toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "%";
  const multiple = outcome.revenueMultiple === null ? "계산 불가" : outcome.revenueMultiple.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) + "배";
  return <section aria-label="성과 요약" className="mt-6 min-w-0">
    <div role="group" aria-label="성과 단계별 카드" className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
    <OverviewGroup title="퍼포먼스" items={[
      { label: "전체 광고비", value: totalBudget > 0 ? formatWon(totalBudget) : "예산 미설정" },
      { label: "집행 광고비", value: formatWon(summary.spend) },
      { label: "남은 광고비", value: totalBudget > 0 ? formatWon(summary.remainingBudget) : "—",
        details: [`소진율 ${percentage(summary.spend, totalBudget)}`] },
    ]} />
    <OverviewGroup title="유입" items={[
      { label: "오가닉DB", value: leads(summary.organicLandingLeads),
        hint: summarizeOrganicChannels(metrics, organicChannels).map(({ name, count }) => `${name} ${number.format(count)}건`).join(" · ") },
      { label: "단톡방 인원", value: people(outcome.chatMembers), details: [`DB 대비 ${rate(outcome.chatToDb)}`],
        hint: `유입단가 ${formatWon(summary.chatRoomEntrantCost)} · 목표 ${people(target)} · 달성률 ${percentage(outcome.chatMembers ?? 0, target ?? 0)}` },
    ]}>
      <div role="group" aria-label="광고DB" className="rounded-lg bg-blue-50 px-2.5 py-2 text-blue-950 dark:bg-blue-950/40 dark:text-blue-100">
        <div className="flex flex-wrap items-center justify-between gap-1" title="구글·메타 광고를 통한 랜딩페이지 접수 합계">
          <span className="text-sm font-semibold">광고DB</span>
          <strong className="text-base tabular-nums">{leads(summary.paidLandingLeads)}</strong>
        </div>
        <dl className="mt-1.5 grid grid-cols-3 gap-2 border-t border-blue-200 pt-2 text-xs dark:border-blue-800" title="현재 평균 CPL로 남은 광고비를 모두 집행할 때의 예상치입니다. 오가닉DB는 제외합니다.">
          {[
            ["평균 CPL", formatWon(forecast.cpl)],
            ["추가 예상 광고DB", leads(forecast.additional)],
            ["최종 예상 광고DB", leads(forecast.final)],
          ].map(([label, value]) => <div key={label} className="min-w-0">
            <dt className="break-keep">{label}</dt>
            <dd className="mt-1 break-words text-sm font-semibold tabular-nums">{value}</dd>
          </div>)}
        </dl>
        {forecast.additional === null && <p className="mt-1 text-xs">{totalBudget <= 0 ? "전체 광고비를 설정하면 예상 건수가 표시됩니다." : "집행 광고비와 광고DB가 있어야 예상 건수를 계산할 수 있습니다."}</p>}
      </div>
    </OverviewGroup>
    <OverviewGroup title="라이브 웨비나" items={[
      { label: "최대 인원", value: people(outcome.livePeak),
        details: [`DB 대비 ${rate(outcome.liveToDb)}`, `톡방 대비 ${rate(outcome.liveToChat)}`] },
      { label: "마지막 인원", value: people(outcome.liveEnd),
        details: [`DB 대비 ${rate(outcome.liveEndToDb)}`, `톡방 대비 ${rate(outcome.liveEndToChat)}`] },
    ]} />
    <OverviewGroup title="유료 결제자" items={[
      { label: "결제 인원", value: people(outcome.payments),
        details: [`DB 대비 ${rate(outcome.paymentToDb)}`, `톡방 대비 ${rate(outcome.paymentToChat)}`, `라이브 대비 ${rate(outcome.paymentToLive)}`] },
      { label: "전체 매출", value: outcome.revenue === null ? "미입력" : formatWon(outcome.revenue),
        details: [`광고비 대비 ${multiple}`] },
    ]} />
    </div>
    <ChatAudienceNotice message={chatAudienceAlert(summary.adLeads, metrics.some(row => row.chatRoomMembers !== null) ? summary.latestChatRoomMembers : null)} />
  </section>;
}

export function AdPerformanceSummaryCards({ metrics, totalBudget, organicChannels = [], className = "mt-6" }: SummaryProps & { className?: string }) {
  const summary = summarizeAdPerformance(metrics, totalBudget);
  const target = chatRoomTarget(metrics, totalBudget);
  const spendColumns = [
    { key: "google", label: "구글", value: summary.googleSpend },
    { key: "meta", label: "메타", value: summary.metaSpend },
    { key: "total", label: "전체", value: summary.spend },
  ].map((item) => ({ ...item, value: formatWon(item.value), detail: totalBudget > 0 ? percentage(item.value, totalBudget) : "예산 미설정",
    valueLabel: `${item.label} 집행비용`, detailLabel: `${item.label} 예산 사용률` }));
  const adColumns = [
    { key: "google", label: "구글", count: summary.googleAdLeads, spend: summary.googleSpend },
    { key: "meta", label: "메타", count: summary.metaAdLeads, spend: summary.metaSpend },
    { key: "total", label: "전체", count: summary.adLeads, spend: summary.spend },
  ].map((item) => ({ key: item.key, label: item.label, value: `${number.format(item.count)}건`,
    detail: formatWon(unitCost(item.spend, item.count)), valueLabel: `${item.label} 광고접수DB`, detailLabel: `${item.label} 광고접수DB단가` }));
  const landingColumns = [
    { key: "google", label: "Google", count: summary.googleLandingLeads, spend: summary.googleSpend },
    { key: "meta", label: "Meta", count: summary.metaLandingLeads, spend: summary.metaSpend },
    { key: "total", label: "전체", count: summary.paidLandingLeads, spend: summary.spend },
  ].map((item) => ({ key: item.key, label: item.label, value: `${number.format(item.count)}건`,
    detail: formatWon(unitCost(item.spend, item.count)), valueLabel: `${item.label} 랜딩페이지접수DB`, detailLabel: `${item.label} 랜딩페이지접수DB단가` }));
  const organicColumns = [
    ...summarizeOrganicChannels(metrics, organicChannels),
    { id: "__total__", name: "전체", count: summary.organicLandingLeads },
  ].map((item) => ({ key: item.id, label: item.name, value: `${number.format(item.count)}건`,
    valueLabel: `${item.name} 오가닉DB` }));

  return <section aria-label="성과 요약" className={`${className} grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3`}>
    <MetricCard title="집행비용" columns={spendColumns} />
    <MetricCard title="광고접수DB" columns={adColumns} />
    <MetricCard title="랜딩페이지접수DB" columns={landingColumns} />
    <MetricCard title="오가닉DB" columns={organicColumns} />
    <MetricCard title="단톡방 유입" columns={[{ key: "chat", label: "누적 단톡방 인원", value: `${number.format(summary.latestChatRoomMembers)}명`,
      detail: formatWon(summary.chatRoomEntrantCost), valueLabel: "누적 단톡방 인원", detailLabel: "단톡방 유입단가" },
      { key: "target", label: "목표 단톡방 인원", value: target === null ? "—" : `${number.format(target)}명`, valueLabel: "목표 단톡방 인원" },
      { key: "achievement", label: "달성률", value: target === null ? "—" : percentage(summary.latestChatRoomMembers, target), valueLabel: "단톡방 인원 달성률" },
    ]} footer={<ChatAudienceNotice message={chatAudienceAlert(summary.adLeads, metrics.some(row => row.chatRoomMembers !== null) ? summary.latestChatRoomMembers : null)} />} />
  </section>;
}
